import { isEnabled } from "@ffp/core";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { prisma, resetDb, signUpAdmin } from "../../test/helpers";

const app = buildApp({ prisma, authRateLimit: 1_000 });
let api: Awaited<ReturnType<typeof signUpAdmin>>;

let sdkKeys: Record<string, string>;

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
  await api({
    method: "PATCH",
    url: "/projects/delivery/flags/novo-pagamento/environments/production",
    payload: { enabled: true, rolloutPercentage: 25 },
  });

  const project = (await api({ method: "GET", url: "/projects/delivery" })).json();
  sdkKeys = {};
  for (const env of project.environments) {
    sdkKeys[env.key] = env.sdkKey;
  }
});

function fetchFlags(authorization?: string) {
  return app.inject({
    method: "GET",
    url: "/sdk/flags",
    headers: authorization ? { authorization } : {},
  });
}

describe("GET /sdk/flags", () => {
  it("gera chaves diferentes por ambiente, com o prefixo ffp_sdk_", () => {
    expect(sdkKeys.production).toMatch(/^ffp_sdk_[0-9a-f]{32}$/);
    expect(sdkKeys.development).not.toBe(sdkKeys.production);
  });

  it("retorna 401 sem o cabeçalho Authorization", async () => {
    const res = await fetchFlags();
    expect(res.statusCode).toBe(401);
  });

  it("retorna 401 com chave inexistente", async () => {
    const res = await fetchFlags("Bearer ffp_sdk_nao_existe");
    expect(res.statusCode).toBe(401);
  });

  it("retorna 401 com cabeçalho mal formatado", async () => {
    const res = await fetchFlags(`Token ${sdkKeys.production}`);
    expect(res.statusCode).toBe(401);
  });

  it("devolve as flags do ambiente da chave", async () => {
    const prod = (await fetchFlags(`Bearer ${sdkKeys.production}`)).json();
    expect(prod.flags["novo-pagamento"]).toEqual({
      key: "novo-pagamento",
      enabled: true,
      rolloutPercentage: 25,
    });

    const dev = (await fetchFlags(`Bearer ${sdkKeys.development}`)).json();
    expect(dev.flags["novo-pagamento"]).toEqual({
      key: "novo-pagamento",
      enabled: false,
    });
  });

  it("a resposta funciona direto no isEnabled do core", async () => {
    await api({
      method: "PATCH",
      url: "/projects/delivery/flags/novo-pagamento/environments/production",
      payload: { rolloutPercentage: null },
    });

    const { flags } = (await fetchFlags(`Bearer ${sdkKeys.production}`)).json();

    expect(isEnabled(flags["novo-pagamento"], false, { userId: "u1" })).toBe(true);
    expect(isEnabled(flags["nao-existe"], true)).toBe(true);
  });
});