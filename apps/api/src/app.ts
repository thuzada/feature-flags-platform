import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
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
  // Prefixo das rotas da API. Em produção é "/api", para o painel ficar na raiz.
  prefix?: string;
  // Pasta com o build do painel. Se existir, a API também serve o painel.
  dashboardDir?: string;
  // Atrás de um proxy (Render, Nginx...), o IP real vem no X-Forwarded-For.
  // Sem isso, o limite de tentativas veria todo mundo com o IP do proxy.
  trustProxy?: boolean;
}

export function buildApp(options: AppOptions) {
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: options.trustProxy ?? false,
  });
  const prefix = options.prefix ?? "";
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

  app.register(
    async (api) => {
      api.get("/health", async () => {
        return { status: "ok" };
      });

      // Rotas abertas: login/cadastro e as rotas do SDK (que usam a chave de SDK).
      api.register(async (open) => {
        registerAuthRoutes(open, prisma, {
          secureCookies: options.secureCookies ?? false,
          authRateLimit: options.authRateLimit ?? 10,
        });
        registerSdkRoutes(open, prisma, events);
      });

      // Rotas de administração: só com sessão válida.
      api.register(async (admin) => {
        admin.addHook("onRequest", requireUser(prisma));
        registerProjectRoutes(admin, prisma);
        registerFlagRoutes(admin, prisma, events);
        registerUserRoutes(admin, prisma);
      });
    },
    { prefix },
  );

  if (options.dashboardDir !== undefined) {
    serveDashboard(app, options.dashboardDir, prefix);
  }

  return app;
}

// Serve o build do painel na mesma origem da API: o cookie de sessão funciona
// sem CORS e sem cookies de terceiros.
function serveDashboard(app: FastifyInstance, root: string, prefix: string) {
  app.register(fastifyStatic, {
    root,
    setHeaders(reply, path) {
      // Os arquivos de assets/ têm o hash do conteúdo no nome: podem ficar em
      // cache para sempre. O index.html precisa ser buscado de novo a cada deploy.
      reply.header(
        "Cache-Control",
        /[\\/]assets[\\/]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache",
      );
    },
  });

  // Rotas do painel (/projects/x, /equipe...) não são arquivos: o navegador
  // recebe o index.html e o Vue Router decide o que mostrar.
  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url === prefix || request.url.startsWith(`${prefix}/`);
    if (request.method === "GET" && prefix !== "" && !isApi) {
      return reply.sendFile("index.html");
    }
    return reply.status(404).send({ error: "not_found" });
  });
}
