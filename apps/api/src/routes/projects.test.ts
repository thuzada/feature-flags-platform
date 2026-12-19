import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { prisma, resetDb, signUpAdmin } from "../../test/helpers";

const app = buildApp({ prisma, authRateLimit: 1_000 });
let api: Awaited<ReturnType<typeof signUpAdmin>>;

beforeEach(async () => {
  await resetDb();
  api = await signUpAdmin(app);
});

function createProject(body: object) {
  return api({ method: "POST", url: "/projects", payload: body });
}

describe("POST /projects", () => {
  it("cria o projeto com os ambientes development e production", async () => {
    const res = await createProject({ key: "app-delivery", name: "App Delivery" });

    expect(res.statusCode).toBe(201);
    const keys = res.json().environments.map((e: { key: string }) => e.key).sort();
    expect(keys).toEqual(["development", "production"]);
  });

  it("recusa chave com caracteres inválidos", async () => {
    const res = await createProject({ key: "App Delivery!", name: "App" });
    expect(res.statusCode).toBe(400);
  });

  it("recusa chave repetida com 409", async () => {
    await createProject({ key: "app-delivery", name: "App Delivery" });
    const res = await createProject({ key: "app-delivery", name: "Outro" });
    expect(res.statusCode).toBe(409);
  });
});

describe("GET /projects/:key", () => {
  it("retorna o projeto com os ambientes", async () => {
    await createProject({ key: "app-delivery", name: "App Delivery" });

    const res = await api({ method: "GET", url: "/projects/app-delivery" });

    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe("App Delivery");
    expect(res.json().environments).toHaveLength(2);
  });

  it("retorna 404 quando o projeto não existe", async () => {
    const res = await api({ method: "GET", url: "/projects/nao-existe" });
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /projects", () => {
  it("retorna lista vazia quando não há projetos", async () => {
    const res = await api({ method: "GET", url: "/projects" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it("lista os projetos em ordem de criação, com a contagem de flags", async () => {
    await createProject({ key: "app-a", name: "App A" });
    await createProject({ key: "app-b", name: "App B" });
    await api({
      method: "POST",
      url: "/projects/app-b/flags",
      payload: { key: "novo-checkout", name: "Novo checkout" },
    });

    const res = await api({ method: "GET", url: "/projects" });
    const projects = res.json();

    expect(projects.map((p: { key: string }) => p.key)).toEqual(["app-a", "app-b"]);
    expect(projects[0]._count.flags).toBe(0);
    expect(projects[1]._count.flags).toBe(1);
  });
});