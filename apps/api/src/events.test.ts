import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { createRedisEvents, type FlagEvents } from "./events";
import { prisma, resetDb, signUpAdmin } from "../test/helpers";
import { closeStreams, openStream } from "../test/sse";

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  throw new Error("REDIS_URL não definida. Suba o Redis com: docker compose up -d");
}

// Canal próprio para cada execução: a API de desenvolvimento pode estar
// usando o mesmo Redis, e os avisos dela não podem se misturar com os do teste.
const channel = `ffp:test:${randomUUID()}`;
const buses: FlagEvents[] = [];
const apps: FastifyInstance[] = [];

async function newBus() {
  const bus = await createRedisEvents(redisUrl!, { channel });
  buses.push(bus);
  return bus;
}

afterEach(closeStreams);

afterAll(async () => {
  await Promise.all(apps.map((app) => app.close()));
  await Promise.all(buses.map((bus) => bus.close()));
});

describe("createRedisEvents", () => {
  it("entrega o aviso publicado numa conexão para quem escuta em outra", async () => {
    const instanceA = await newBus();
    const instanceB = await newBus();
    const received = new Promise<string>((resolve) => instanceB.subscribe(resolve));

    await instanceA.publish("env-1");

    expect(await received).toBe("env-1");
  });

  it("para de avisar quem cancelou a inscrição", async () => {
    const instanceA = await newBus();
    const instanceB = await newBus();
    const canceled: string[] = [];
    const cancel = instanceB.subscribe((id) => canceled.push(id));
    cancel();
    const received = new Promise<string>((resolve) => instanceB.subscribe(resolve));

    await instanceA.publish("env-2");

    expect(await received).toBe("env-2");
    expect(canceled).toEqual([]);
  });

  it("falha na hora se o Redis não responde", async () => {
    await expect(
      createRedisEvents("redis://127.0.0.1:1", { channel }),
    ).rejects.toThrow();
  });
});

describe("duas instâncias da API ligadas pelo Redis", () => {
  it("um PATCH na instância A chega ao stream aberto na instância B", async () => {
    await resetDb();
    const apiA = buildApp({ prisma, authRateLimit: 1_000, events: await newBus() });
    const apiB = buildApp({ prisma, authRateLimit: 1_000, events: await newBus() });
    apps.push(apiA, apiB);
    const baseUrlB = await apiB.listen({ port: 0, host: "127.0.0.1" });
    const adminA = await signUpAdmin(apiA);

    await adminA({
      method: "POST",
      url: "/projects",
      payload: { key: "delivery", name: "Delivery" },
    });
    await adminA({
      method: "POST",
      url: "/projects/delivery/flags",
      payload: { key: "novo-pagamento", name: "Novo pagamento" },
    });
    const project = (await adminA({ method: "GET", url: "/projects/delivery" })).json();
    const production = project.environments.find(
      (env: { key: string }) => env.key === "production",
    );

    const stream = await openStream(baseUrlB, `Bearer ${production.sdkKey}`);
    await stream.nextEvent();

    await adminA({
      method: "PATCH",
      url: "/projects/delivery/flags/novo-pagamento/environments/production",
      payload: { enabled: true },
    });

    expect((await stream.nextEvent()).data.flags["novo-pagamento"]).toMatchObject({
      enabled: true,
    });
  });
});
