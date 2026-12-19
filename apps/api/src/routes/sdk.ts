import type { FlagDefinition } from "@ffp/core";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db";

export function registerSdkRoutes(app: FastifyInstance, prisma: Db) {
  app.get("/sdk/flags", async (request, reply) => {
    const sdkKey = extractBearerToken(request.headers.authorization);
    if (sdkKey === undefined) {
      return reply.status(401).send({ error: "unauthorized" });
    }

    const environment = await prisma.environment.findUnique({
      where: { sdkKey },
      include: { flagStates: { include: { flag: { select: { key: true } } } } },
    });
    if (environment === null) {
      return reply.status(401).send({ error: "unauthorized" });
    }

    const flags: Record<string, FlagDefinition> = {};
    for (const state of environment.flagStates) {
      flags[state.flag.key] = {
        key: state.flag.key,
        enabled: state.enabled,
        rolloutPercentage: state.rolloutPercentage ?? undefined,
      };
    }

    return { flags };
  });
}

function extractBearerToken(header: string | undefined): string | undefined {
    if (!header?.startsWith("Bearer ")) {
      return undefined;
    }
  
    const token = header.slice("Bearer ".length).trim();
    return token === "" ? undefined : token;
  }