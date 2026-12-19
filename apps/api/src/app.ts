import Fastify from "fastify";
import { ZodError } from "zod";
import type { Db } from "./db";
import { createMemoryEvents, type FlagEvents } from "./events";
import { Prisma } from "./generated/prisma/client";
import { registerProjectRoutes } from "./routes/projects";
import { registerFlagRoutes } from "./routes/flags";
import { registerSdkRoutes } from "./routes/sdk";

export function buildApp(options: { prisma: Db; events?: FlagEvents; logger?: boolean }) {
  const app = Fastify({ logger: options.logger ?? false });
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
    request.log.error(error);
    return reply.status(500).send({ error: "internal" });
  });

  app.get("/health", async () => {
    return { status: "ok" };
  });

  registerProjectRoutes(app, options.prisma);
  registerFlagRoutes(app, options.prisma, events);
  registerSdkRoutes(app, options.prisma, events);

  return app;
}
