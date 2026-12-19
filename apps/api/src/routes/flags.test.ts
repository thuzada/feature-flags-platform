import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { createMemoryEvents } from "../events";
import { prisma, resetDb, signUpAdmin } from "../../test/helpers";

const events = createMemoryEvents();
const app = buildApp({ prisma, authRateLimit: 1_000, events });
let api: Awaited<ReturnType<typeof signUpAdmin>>;

type State = {
  enabled: boolean;
  rolloutPercentage: number | null;
  environment: { key: string };
};

beforeEach(async () => {
  await resetDb();
  api = await signUpAdmin(app);
  await api({
    method: "POST",
    url: "/projects",
    payload: { key: "delivery", name: "Delivery" },
  });
});

function createFlag(body: object, projectKey = "delivery") {
  return api({ method: "POST", url: `/projects/${projectKey}/flags`, payload: body });
}

function listFlags(projectKey = "delivery") {
  return api({ method: "GET", url: `/projects/${projectKey}/flags` });
}

function updateState(envKey: string, body: object) {
  return api({
    method: "PATCH",
    url: `/projects/delivery/flags/novo-pagamento/environments/${envKey}`,
    payload: body,
  });
}

async function stateIn(envKey: string): Promise<State | undefined> {
  const flags = (await listFlags()).json();
  return flags[0].states.find((s: State) => s.environment.key === envKey);
}

const novoPagamento = { key: "novo-pagamento", name: "Novo pagamento" };

describe("POST /projects/:projectKey/flags", () => {
  it("cria a flag desligada em todos os ambientes", async () => {
    const res = await createFlag(novoPagamento);

    expect(res.statusCode).toBe(201);
    const states: State[] = res.json().states;
    expect(states).toHaveLength(2);
    expect(states.every((s) => s.enabled === false)).toBe(true);
  });

  it("retorna 404 se o projeto não existe", async () => {
    const res = await createFlag(novoPagamento, "nao-existe");
    expect(res.statusCode).toBe(404);
  });

  it("recusa chave repetida no mesmo projeto", async () => {
    await createFlag(novoPagamento);
    const res = await createFlag(novoPagamento);
    expect(res.statusCode).toBe(409);
  });

  it("permite a mesma chave em projetos diferentes", async () => {
    await api({
      method: "POST",
      url: "/projects",
      payload: { key: "outro", name: "Outro" },
    });
    await createFlag(novoPagamento);

    const res = await createFlag(novoPagamento, "outro");
    expect(res.statusCode).toBe(201);
  });
});

describe("GET /projects/:projectKey/flags", () => {
  it("lista as flags com o estado de cada ambiente", async () => {
    await createFlag(novoPagamento);
    await createFlag({ key: "banner-natal", name: "Banner de Natal" });

    const res = await listFlags();

    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(2);
    expect(res.json()[0].states).toHaveLength(2);
  });

  it("retorna 404 se o projeto não existe", async () => {
    const res = await listFlags("nao-existe");
    expect(res.statusCode).toBe(404);
  });
});

describe("PATCH /projects/:projectKey/flags/:flagKey/environments/:envKey", () => {
  beforeEach(async () => {
    await createFlag(novoPagamento);
  });

  it("liga em production sem afetar development", async () => {
    const res = await updateState("production", { enabled: true });

    expect(res.statusCode).toBe(200);
    expect((await stateIn("production"))?.enabled).toBe(true);
    expect((await stateIn("development"))?.enabled).toBe(false);
  });

  it("define e remove o percentual", async () => {
    await updateState("production", { rolloutPercentage: 25 });
    expect((await stateIn("production"))?.rolloutPercentage).toBe(25);

    await updateState("production", { rolloutPercentage: null });
    expect((await stateIn("production"))?.rolloutPercentage).toBeNull();
  });

  it("mantém o percentual quando só o enabled muda", async () => {
    await updateState("production", { rolloutPercentage: 25 });
    await updateState("production", { enabled: true });

    expect((await stateIn("production"))?.rolloutPercentage).toBe(25);
  });

  it("recusa percentual fora de 0 a 100", async () => {
    const res = await updateState("production", { rolloutPercentage: 150 });
    expect(res.statusCode).toBe(400);
  });

  it("recusa corpo vazio", async () => {
    const res = await updateState("production", {});
    expect(res.statusCode).toBe(400);
  });

  it("retorna 404 para ambiente inexistente", async () => {
    const res = await updateState("staging", { enabled: true });
    expect(res.statusCode).toBe(404);
  });
});
describe("avisos de mudança", () => {
  it("avisa só o ambiente alterado pelo PATCH", async () => {
    await createFlag(novoPagamento);
    const avisados: string[] = [];
    const cancelar = events.subscribe((id) => avisados.push(id));

    await updateState("production", { enabled: true });
    cancelar();

    const production = await prisma.environment.findFirstOrThrow({
      where: { key: "production", project: { key: "delivery" } },
    });
    expect(avisados).toEqual([production.id]);
  });

  it("avisa todos os ambientes quando uma flag é criada", async () => {
    const avisados: string[] = [];
    const cancelar = events.subscribe((id) => avisados.push(id));

    await createFlag(novoPagamento);
    cancelar();

    expect(avisados).toHaveLength(2);
  });

  it("não avisa quando o PATCH falha", async () => {
    const avisados: string[] = [];
    const cancelar = events.subscribe((id) => avisados.push(id));

    await updateState("production", { enabled: true });
    cancelar();

    expect(avisados).toEqual([]);
  });
});
