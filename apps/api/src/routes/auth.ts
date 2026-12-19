import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  clearSessionCookie,
  createSession,
  findSessionUser,
  hashToken,
  publicUser,
  SESSION_COOKIE,
  setSessionCookie,
} from "../auth/session";
import type { Db } from "../db";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(8, "a senha precisa de pelo menos 8 caracteres").max(200);
const name = z.string().trim().min(1).max(100);

const setupBody = z.object({ name, email, password });
const loginBody = z.object({ email, password: z.string().max(200) });
const registerBody = z.object({ token: z.string().min(1), name, email, password });

// Número qualquer que identifica a trava do "primeiro acesso" no Postgres.
const SETUP_LOCK = 7_364_721;

export interface AuthOptions {
  secureCookies: boolean;
  // Tentativas por IP a cada 15 minutos nas rotas de login e cadastro.
  authRateLimit: number;
}

export function registerAuthRoutes(app: FastifyInstance, prisma: Db, options: AuthOptions) {
  const limited = {
    config: { rateLimit: { max: options.authRateLimit, timeWindow: "15 minutes" } },
  };

  // Hash de uma senha qualquer, calculado uma vez só. Quando o e-mail não existe,
  // o login compara com ele mesmo assim: a resposta demora o mesmo tempo, e não
  // dá para descobrir quais e-mails têm conta medindo o tempo.
  let dummyHash: Promise<string> | undefined;

  app.get("/auth/session", async (request) => {
    const user = await findSessionUser(prisma, request.cookies[SESSION_COOKIE]);
    const setupRequired = user === null && (await prisma.user.count()) === 0;
    return { user, setupRequired };
  });

  // Primeiro acesso: só funciona enquanto não existe nenhum usuário.
  app.post("/auth/setup", limited, async (request, reply) => {
    const body = setupBody.parse(request.body);
    const passwordHash = await hashPassword(body.password);

    const user = await prisma.$transaction(async (tx) => {
      // A trava impede que dois "primeiros acessos" simultâneos criem dois admins.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SETUP_LOCK})`;
      if ((await tx.user.count()) > 0) {
        return null;
      }
      return tx.user.create({
        data: { name: body.name, email: body.email, passwordHash },
        select: publicUser,
      });
    });
    if (user === null) {
      return reply.status(409).send({ error: "already_set_up" });
    }

    setSessionCookie(reply, await createSession(prisma, user.id), options.secureCookies);
    return reply.status(201).send({ user });
  });

  app.post("/auth/login", limited, async (request, reply) => {
    const body = loginBody.parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });

    dummyHash ??= hashPassword("senha-que-nao-pertence-a-ninguem");
    const valid = await verifyPassword(body.password, user?.passwordHash ?? (await dummyHash));
    if (user === null || !valid) {
      // Mesma resposta para e-mail inexistente e senha errada.
      return reply.status(401).send({ error: "invalid_credentials" });
    }

    setSessionCookie(reply, await createSession(prisma, user.id), options.secureCookies);
    return { user: { id: user.id, email: user.email, name: user.name } };
  });

  app.post("/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) {
      await prisma.session.deleteMany({ where: { id: hashToken(token) } });
    }
    clearSessionCookie(reply);
    return reply.status(204).send();
  });

  // Para a tela de convite avisar logo se o link não vale mais.
  app.get<{ Params: { token: string } }>(
    "/auth/invites/:token",
    limited,
    async (request) => {
      const invite = await prisma.invite.findUnique({
        where: { id: hashToken(request.params.token) },
      });
      const valid = invite !== null && invite.usedAt === null && invite.expiresAt > new Date();
      return { valid };
    },
  );

  // Cadastro pelo link de convite.
  app.post("/auth/register", limited, async (request, reply) => {
    const body = registerBody.parse(request.body);
    const passwordHash = await hashPassword(body.password);
    const inviteId = hashToken(body.token);

    const user = await prisma.$transaction(async (tx) => {
      // Marca o convite como usado só se ainda estiver livre e no prazo. Se dois
      // cadastros usarem o mesmo link ao mesmo tempo, só um consegue.
      const used = await tx.invite.updateMany({
        where: { id: inviteId, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (used.count === 0) {
        return null;
      }
      // E-mail repetido estoura aqui (409) e desfaz o uso do convite.
      return tx.user.create({
        data: { name: body.name, email: body.email, passwordHash },
        select: publicUser,
      });
    });
    if (user === null) {
      return reply.status(410).send({ error: "invalid_invite" });
    }

    setSessionCookie(reply, await createSession(prisma, user.id), options.secureCookies);
    return reply.status(201).send({ user });
  });
}
