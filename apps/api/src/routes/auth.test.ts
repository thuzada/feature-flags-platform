import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { hashToken } from "../auth/session";
import { prisma, resetDb, sessionCookie, signUpAdmin, testAdmin } from "../../test/helpers";

const app = buildApp({ prisma, authRateLimit: 1_000 });

beforeEach(async () => {
  await resetDb();
});

function login(email: string, password: string) {
  return app.inject({ method: "POST", url: "/auth/login", payload: { email, password } });
}

function getSession(cookie?: string) {
  return app.inject({
    method: "GET",
    url: "/auth/session",
    headers: cookie ? { cookie } : {},
  });
}

async function createInvite() {
  const admin = await signUpAdmin(app);
  const res = await admin({ method: "POST", url: "/invites" });
  expect(res.statusCode).toBe(201);
  return res.json().token as string;
}

function register(token: string, email = "pessoa@ffp.test") {
  return app.inject({
    method: "POST",
    url: "/auth/register",
    payload: { token, name: "Pessoa Convidada", email, password: "outra-senha-456" },
  });
}

describe("primeiro acesso", () => {
  it("pede o primeiro acesso enquanto não há usuários", async () => {
    expect((await getSession()).json()).toEqual({ user: null, setupRequired: true });
  });

  it("cria o admin, já entra e não deixa repetir", async () => {
    const res = await app.inject({ method: "POST", url: "/auth/setup", payload: testAdmin });
    expect(res.statusCode).toBe(201);

    const session = (await getSession(sessionCookie(res))).json();
    expect(session.user).toMatchObject({ name: testAdmin.name, email: testAdmin.email });
    expect(session.setupRequired).toBe(false);

    const again = await app.inject({ method: "POST", url: "/auth/setup", payload: testAdmin });
    expect(again.statusCode).toBe(409);
  });

  it("cria um admin só, mesmo com dois pedidos ao mesmo tempo", async () => {
    const results = await Promise.all([
      app.inject({ method: "POST", url: "/auth/setup", payload: testAdmin }),
      app.inject({
        method: "POST",
        url: "/auth/setup",
        payload: { ...testAdmin, email: "outro@ffp.test" },
      }),
    ]);

    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await prisma.user.count()).toBe(1);
  });

  it("recusa senha curta e e-mail inválido", async () => {
    const curta = await app.inject({
      method: "POST",
      url: "/auth/setup",
      payload: { ...testAdmin, password: "1234567" },
    });
    const email = await app.inject({
      method: "POST",
      url: "/auth/setup",
      payload: { ...testAdmin, email: "nao-e-email" },
    });

    expect(curta.statusCode).toBe(400);
    expect(email.statusCode).toBe(400);
  });

  it("guarda só o hash da senha", async () => {
    await signUpAdmin(app);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: testAdmin.email } });

    expect(user.passwordHash).not.toContain(testAdmin.password);
    expect(user.passwordHash).toMatch(/^scrypt\$/);
  });
});

describe("cookie de sessão", () => {
  it("é httpOnly, SameSite=Lax e vale para o site todo", async () => {
    const res = await app.inject({ method: "POST", url: "/auth/setup", payload: testAdmin });
    const cookie = res.cookies.find((c) => c.name === "ffp_session");

    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    expect(cookie?.secure).toBeFalsy();
  });

  it("só trafega por HTTPS quando secureCookies está ligado", async () => {
    const secureApp = buildApp({ prisma, authRateLimit: 1_000, secureCookies: true });
    const res = await secureApp.inject({ method: "POST", url: "/auth/setup", payload: testAdmin });

    expect(res.cookies.find((c) => c.name === "ffp_session")?.secure).toBe(true);
  });
});

describe("login e logout", () => {
  beforeEach(async () => {
    await signUpAdmin(app);
  });

  it("entra com e-mail e senha corretos, sem diferenciar maiúsculas no e-mail", async () => {
    const res = await login("ADMIN@ffp.test", testAdmin.password);

    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(testAdmin.email);
    const session = (await getSession(sessionCookie(res))).json();
    expect(session.user.email).toBe(testAdmin.email);
  });

  it("dá a mesma resposta para senha errada e e-mail inexistente", async () => {
    const senhaErrada = await login(testAdmin.email, "senha-errada-000");
    const semConta = await login("ninguem@ffp.test", testAdmin.password);

    expect(senhaErrada.statusCode).toBe(401);
    expect(semConta.statusCode).toBe(401);
    expect(senhaErrada.json()).toEqual(semConta.json());
  });

  it("depois do logout o cookie não vale mais", async () => {
    const cookie = sessionCookie(await login(testAdmin.email, testAdmin.password));

    const res = await app.inject({ method: "POST", url: "/auth/logout", headers: { cookie } });

    expect(res.statusCode).toBe(204);
    expect((await getSession(cookie)).json().user).toBeNull();
  });

  it("não aceita sessão vencida", async () => {
    const cookie = sessionCookie(await login(testAdmin.email, testAdmin.password));
    const token = cookie.replace("ffp_session=", "");
    await prisma.session.update({
      where: { id: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const res = await app.inject({ method: "GET", url: "/projects", headers: { cookie } });
    expect(res.statusCode).toBe(401);
  });
});

describe("rotas protegidas", () => {
  it("exigem sessão nas rotas de administração", async () => {
    await signUpAdmin(app);
    const requests = [
      { method: "GET", url: "/projects" },
      { method: "POST", url: "/projects", payload: { key: "x1", name: "X" } },
      { method: "GET", url: "/projects/x1" },
      { method: "GET", url: "/projects/x1/flags" },
      { method: "PATCH", url: "/projects/x1/flags/f/environments/production", payload: {} },
      { method: "GET", url: "/users" },
      { method: "POST", url: "/invites" },
    ] as const;

    for (const request of requests) {
      const semCookie = await app.inject(request);
      const cookieFalso = await app.inject({
        ...request,
        headers: { cookie: "ffp_session=inventado" },
      });
      expect(semCookie.statusCode, `${request.method} ${request.url}`).toBe(401);
      expect(cookieFalso.statusCode, `${request.method} ${request.url}`).toBe(401);
    }
  });

  it("deixam abertas a saúde da API e as rotas do SDK", async () => {
    expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
    // O SDK continua usando a chave de SDK (aqui inexistente), não a sessão.
    const sdk = await app.inject({
      method: "GET",
      url: "/sdk/flags",
      headers: { authorization: "Bearer ffp_sdk_nao_existe" },
    });
    expect(sdk.json()).toEqual({ error: "unauthorized" });
  });
});

describe("convites", () => {
  it("cadastra pelo convite, entra na hora e lista a pessoa na equipe", async () => {
    const token = await createInvite();
    expect((await app.inject({ method: "GET", url: `/auth/invites/${token}` })).json()).toEqual({
      valid: true,
    });

    const res = await register(token);
    expect(res.statusCode).toBe(201);

    const pessoa = await app.inject({
      method: "GET",
      url: "/users",
      headers: { cookie: sessionCookie(res) },
    });
    expect(pessoa.json().map((u: { email: string }) => u.email)).toEqual([
      testAdmin.email,
      "pessoa@ffp.test",
    ]);
  });

  it("cada convite vale uma vez só", async () => {
    const token = await createInvite();
    await register(token);

    expect((await register(token, "outra@ffp.test")).statusCode).toBe(410);
    expect((await app.inject({ method: "GET", url: `/auth/invites/${token}` })).json()).toEqual({
      valid: false,
    });
  });

  it("não aceita convite vencido nem inventado", async () => {
    const token = await createInvite();
    await prisma.invite.update({
      where: { id: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    expect((await register(token)).statusCode).toBe(410);
    expect((await register("inventado")).statusCode).toBe(410);
  });

  it("e-mail já cadastrado dá 409 e não gasta o convite", async () => {
    const token = await createInvite();

    expect((await register(token, testAdmin.email)).statusCode).toBe(409);
    expect((await register(token)).statusCode).toBe(201);
  });

  it("guarda só o hash do token do convite", async () => {
    const token = await createInvite();
    const invite = await prisma.invite.findFirstOrThrow();

    expect(invite.id).not.toBe(token);
    expect(invite.id).toBe(hashToken(token));
  });
});

describe("limite de tentativas", () => {
  it("bloqueia o login depois de muitas tentativas do mesmo IP", async () => {
    const limitedApp = buildApp({ prisma, authRateLimit: 3 });
    const attempt = () =>
      limitedApp.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "x@ffp.test", password: "chute-qualquer" },
      });

    for (let i = 0; i < 3; i++) {
      expect((await attempt()).statusCode).toBe(401);
    }
    const blocked = await attempt();
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toBe("rate_limited");
  });
});
