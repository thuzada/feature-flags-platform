import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "../db";

export const SESSION_COOKIE = "ffp_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionUser = { id: string; email: string; name: string };

export const publicUser = { id: true, email: true, name: true } as const;

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

// 32 bytes aleatórios: impossível de adivinhar.
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

// No banco vai só o hash do token (veja o comentário no schema.prisma).
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(prisma: Db, userId: string): Promise<string> {
  const token = newToken();
  await prisma.session.create({
    data: {
      id: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return token;
}

export async function findSessionUser(
  prisma: Db,
  token: string | undefined,
): Promise<SessionUser | null> {
  if (!token) {
    return null;
  }
  const session = await prisma.session.findUnique({
    where: { id: hashToken(token) },
    include: { user: { select: publicUser } },
  });
  if (session === null) {
    return null;
  }
  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  return session.user;
}

export function setSessionCookie(reply: FastifyReply, token: string, secure: boolean) {
  reply.setCookie(SESSION_COOKIE, token, {
    // httpOnly: o JavaScript da página não lê o cookie, então um XSS não rouba a sessão.
    httpOnly: true,
    // lax: o navegador não manda o cookie em POST/PATCH vindos de outros sites (CSRF).
    sameSite: "lax",
    // Em produção o cookie só trafega por HTTPS.
    secure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

// Hook das rotas de administração: sem sessão válida, 401.
export function requireUser(prisma: Db) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    request.user = await findSessionUser(prisma, request.cookies[SESSION_COOKIE]);
    if (request.user === null) {
      return reply.status(401).send({ error: "unauthorized" });
    }
  };
}
