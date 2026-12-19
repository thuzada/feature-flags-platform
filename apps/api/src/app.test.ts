import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { prisma } from "../test/helpers";

describe("GET /health", () => {
  it("responde 200 com status ok", async () => {
    const app = buildApp({ prisma, authRateLimit: 1_000 });
    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });
});

describe("modo produção: API em /api e painel na raiz", () => {
  // Um "build do painel" de mentira, só com o necessário para o teste.
  const dashboardDir = mkdtempSync(join(tmpdir(), "ffp-dashboard-"));
  writeFileSync(join(dashboardDir, "index.html"), "<!doctype html><div id=app></div>");
  mkdirSync(join(dashboardDir, "assets"));
  writeFileSync(join(dashboardDir, "assets", "index-abc123.js"), "console.log(1)");

  const app = buildApp({ prisma, authRateLimit: 1_000, prefix: "/api", dashboardDir });

  it("responde a API só dentro de /api", async () => {
    expect((await app.inject({ method: "GET", url: "/api/health" })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/api/projects" })).statusCode).toBe(401);
  });

  it("serve o painel na raiz e nas rotas do Vue Router", async () => {
    for (const url of ["/", "/projects/demo", "/equipe"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).toContain('<div id=app>');
      expect(res.headers["cache-control"], url).toBe("no-cache");
    }
  });

  it("deixa os assets com hash em cache para sempre", async () => {
    const res = await app.inject({ method: "GET", url: "/assets/index-abc123.js" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("dá 404 em JSON para rota de API inexistente e para métodos que não são GET", async () => {
    const api = await app.inject({ method: "GET", url: "/api/nao-existe" });
    const post = await app.inject({ method: "POST", url: "/qualquer-coisa" });

    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: "not_found" });
    expect(post.statusCode).toBe(404);
  });
});

describe("atrás de um proxy", () => {
  function tryLogin(app: ReturnType<typeof buildApp>, ip: string) {
    return app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { "x-forwarded-for": ip },
      payload: { email: "x@ffp.test", password: "chute-qualquer" },
    });
  }

  it("com trustProxy, conta as tentativas pelo IP real de cada pessoa", async () => {
    const app = buildApp({ prisma, authRateLimit: 2, trustProxy: true });

    await tryLogin(app, "203.0.113.1");
    await tryLogin(app, "203.0.113.1");
    expect((await tryLogin(app, "203.0.113.1")).statusCode).toBe(429);
    // Outra pessoa, mesmo proxy: não foi bloqueada junto.
    expect((await tryLogin(app, "203.0.113.2")).statusCode).toBe(401);
  });

  it("sem trustProxy, ignora o cabeçalho (que qualquer um pode forjar)", async () => {
    const app = buildApp({ prisma, authRateLimit: 2 });

    await tryLogin(app, "203.0.113.1");
    await tryLogin(app, "203.0.113.2");
    expect((await tryLogin(app, "203.0.113.3")).statusCode).toBe(429);
  });
});
