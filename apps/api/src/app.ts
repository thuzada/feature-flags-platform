import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { ZodError } from "zod";
import { requireUser } from "./auth/session";
import type { Db } from "./db";
import { createMemoryEvents, type FlagEvents } from "./events";
import { Prisma } from "./generated/prisma/client";
import { registerAuthRoutes } from "./routes/auth";
import { registerFlagRoutes } from "./routes/flags";
import { registerProjectRoutes } from "./routes/projects";
import { registerSdkRoutes } from "./routes/sdk";
import { registerUserRoutes } from "./routes/users";

export interface AppOptions {
  prisma: Db;
  events?: FlagEvents;
  logger?: boolean;
  // Cookie de sessão só por HTTPS. Ligado em produção.
  secureCookies?: boolean;
  // Tentativas de login/cadastro por IP a cada 15 minutos.
  authRateLimit?: number;
}

export function buildApp(options: AppOptions) {
  const app = Fastify({ logger: options.logger ?? false });
  const prisma = options.prisma;
  const events = options.events ?? createMemoryEvents();

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send({ error: "validation", issues: error.issues });
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return reply.status(409).send({ error: "conflict" });
    }
    // Erros do próprio Fastify e dos plugins que já dizem o status (JSON
    // malformado = 400, limite de tentativas = 429...) mantêm esse status.
    const known = error as { statusCode?: unknown; code?: unknown; message?: unknown };
    if (typeof known.statusCode === "number" && known.statusCode < 500) {
      return reply.status(known.statusCode).send({
        error:
          typeof known.code === "string"
            ? known.code
            : known.statusCode === 429
              ? "rate_limited"
              : "bad_request",
        message: typeof known.message === "string" ? known.message : undefined,
      });
    }
    request.log.error(error);
    return reply.status(500).send({ error: "internal" });
  });

  app.decorateRequest("user", null);
  app.register(cookie);
  app.register(rateLimit, { global: false });

  app.get("/health", async () => {
    return { status: "ok" };
  });

  // Rotas abertas: login/cadastro e as rotas do SDK (que usam a chave de SDK).
  app.register(async (open) => {
    registerAuthRoutes(open, prisma, {
      secureCookies: options.secureCookies ?? false,
      authRateLimit: options.authRateLimit ?? 10,
    });
    registerSdkRoutes(open, prisma, events);
  });

  // Rotas de administração: só com sessão válida.
  app.register(async (admin) => {
    admin.addHook("onRequest", requireUser(prisma));
    registerProjectRoutes(admin, prisma);
    registerFlagRoutes(admin, prisma, events);
    registerUserRoutes(admin, prisma);
  });

  return app;
}
