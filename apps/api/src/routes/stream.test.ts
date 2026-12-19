import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { prisma, resetDb, signUpAdmin } from "../../test/helpers";
import { closeStreams, openStream as openSse } from "../../test/sse";

// O stream precisa de uma conexão HTTP de verdade (o app.inject espera a resposta
// terminar, e o stream nunca termina). Por isso aqui a API sobe numa porta livre.
const app = buildApp({ prisma, authRateLimit: 1_000 });
let api: Awaited<ReturnType<typeof signUpAdmin>>;
let baseUrl = "";
let sdkKeys: Record<string, string> = {};

beforeAll(async () => {
  baseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDb();
  api = await signUpAdmin(app);
  await api({
    method: "POST",
    url: "/projects",
    payload: { key: "delivery", name: "Delivery" },
  });
  await api({
    method: "POST",
    url: "/projects/delivery/flags",
    payload: { key: "novo-pagamento", name: "Novo pagamento" },
  });

  const project = (await api({ method: "GET", url: "/projects/delivery" })).json();
  sdkKeys = {};
  for (const env of project.environments) {
    sdkKeys[env.key] = env.sdkKey;
  }
});

afterEach(closeStreams);

function openStream(authorization?: string) {
  return openSse(baseUrl, authorization);
}

function updateState(envKey: string, body: object) {
  return api({
    method: "PATCH",
    url: `/projects/delivery/flags/novo-pagamento/environments/${envKey}`,
    payload: body,
  });
}

describe("GET /sdk/stream", () => {
  it("retorna 401 sem chave válida", async () => {
    expect((await openStream()).status).toBe(401);
    expect((await openStream("Bearer ffp_sdk_nao_existe")).status).toBe(401);
  });

  it("abre um stream de eventos e manda o estado atual logo de cara", async () => {
    const stream = await openStream(`Bearer ${sdkKeys.production}`);

    expect(stream.status).toBe(200);
    expect(stream.headers.get("content-type")).toBe("text/event-stream");
    expect(await stream.nextEvent()).toEqual({
      event: "flags",
      data: { flags: { "novo-pagamento": { key: "novo-pagamento", enabled: false } } },
    });
  });

  it("manda as flags de novo quando algo muda no ambiente", async () => {
    const stream = await openStream(`Bearer ${sdkKeys.production}`);
    await stream.nextEvent();

    await updateState("production", { enabled: true, rolloutPercentage: 25 });

    expect((await stream.nextEvent()).data.flags["novo-pagamento"]).toEqual({
      key: "novo-pagamento",
      enabled: true,
      rolloutPercentage: 25,
    });
  });

  it("não avisa quem está em outro ambiente", async () => {
    const dev = await openStream(`Bearer ${sdkKeys.development}`);
    await dev.nextEvent();

    // Se o development recebesse o aviso do production, o próximo evento dele
    // ainda não teria o percentual 10.
    await updateState("production", { enabled: true });
    await updateState("development", { rolloutPercentage: 10 });

    expect((await dev.nextEvent()).data.flags["novo-pagamento"]).toEqual({
      key: "novo-pagamento",
      enabled: false,
      rolloutPercentage: 10,
    });
  });

  it("avisa todas as conexões do mesmo ambiente", async () => {
    const first = await openStream(`Bearer ${sdkKeys.production}`);
    const second = await openStream(`Bearer ${sdkKeys.production}`);
    await first.nextEvent();
    await second.nextEvent();

    await updateState("production", { enabled: true });

    expect((await first.nextEvent()).data.flags["novo-pagamento"]).toMatchObject({ enabled: true });
    expect((await second.nextEvent()).data.flags["novo-pagamento"]).toMatchObject({ enabled: true });
  });
});
