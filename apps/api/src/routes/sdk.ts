import type { ServerResponse } from "node:http";
import type { FlagDefinition } from "@ffp/core";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db";
import type { FlagEvents } from "../events";

const HEARTBEAT_MS = 25_000;

export function registerSdkRoutes(app: FastifyInstance, prisma: Db, events: FlagEvents) {
  // Conexões de stream abertas, agrupadas pelo id do ambiente.
  const streams = new Map<string, Set<ServerResponse>>();

  // Fila única: cada leitura do banco + envio só começa quando a anterior termina.
  // Assim uma leitura antiga nunca chega ao SDK depois de uma mais nova.
  let queue = Promise.resolve();
  function enqueue(task: () => Promise<void>) {
    queue = queue
      .then(task)
      .catch((error) => app.log.error(error, "falha ao enviar flags pelo stream"));
  }

  async function findEnvironmentId(authorization: string | undefined) {
    const sdkKey = extractBearerToken(authorization);
    if (sdkKey === undefined) {
      return undefined;
    }
    const environment = await prisma.environment.findUnique({
      where: { sdkKey },
      select: { id: true },
    });
    return environment?.id;
  }

  async function flagsMessage(environmentId: string) {
    const flags = await loadFlags(prisma, environmentId);
    return `event: flags\ndata: ${JSON.stringify({ flags })}\n\n`;
  }

  app.get("/sdk/flags", async (request, reply) => {
    const environmentId = await findEnvironmentId(request.headers.authorization);
    if (environmentId === undefined) {
      return reply.status(401).send({ error: "unauthorized" });
    }
    return { flags: await loadFlags(prisma, environmentId) };
  });

  app.get("/sdk/stream", async (request, reply) => {
    const environmentId = await findEnvironmentId(request.headers.authorization);
    if (environmentId === undefined) {
      return reply.status(401).send({ error: "unauthorized" });
    }

    // A partir daqui a resposta é nossa: o Fastify não fecha a conexão.
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    const group = streams.get(environmentId) ?? new Set<ServerResponse>();
    group.add(res);
    streams.set(environmentId, group);

    // Primeira mensagem: o estado atual. Passa pela fila para respeitar a ordem.
    enqueue(async () => write(res, await flagsMessage(environmentId)));

    // Comentário vazio de tempos em tempos: proxies fecham conexões "paradas".
    const heartbeat = setInterval(() => write(res, ": ping\n\n"), HEARTBEAT_MS);

    res.on("close", () => {
      clearInterval(heartbeat);
      group.delete(res);
      if (group.size === 0) {
        streams.delete(environmentId);
      }
    });
  });

  const unsubscribe = events.subscribe((environmentId) => {
    if (!streams.has(environmentId)) {
      return;
    }
    enqueue(async () => {
      const group = streams.get(environmentId);
      if (group === undefined) {
        return;
      }
      const message = await flagsMessage(environmentId);
      for (const res of group) {
        write(res, message);
      }
    });
  });

  // Sem isto o app.close() ficaria esperando as conexões de stream para sempre.
  app.addHook("preClose", async () => {
    unsubscribe();
    for (const group of streams.values()) {
      for (const res of group) {
        res.end();
      }
    }
  });
}

async function loadFlags(prisma: Db, environmentId: string) {
  const states = await prisma.flagState.findMany({
    where: { environmentId },
    include: { flag: { select: { key: true } } },
  });

  const flags: Record<string, FlagDefinition> = {};
  for (const state of states) {
    flags[state.flag.key] = {
      key: state.flag.key,
      enabled: state.enabled,
      rolloutPercentage: state.rolloutPercentage ?? undefined,
    };
  }
  return flags;
}

function write(res: ServerResponse, text: string) {
  if (!res.destroyed && !res.writableEnded) {
    res.write(text);
  }
}

function extractBearerToken(header: string | undefined): string | undefined {
  if (!header?.startsWith("Bearer ")) {
    return undefined;
  }

  const token = header.slice("Bearer ".length).trim();
  return token === "" ? undefined : token;
}
