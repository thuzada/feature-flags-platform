import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import { createPrisma } from "../src/db";

export const prisma = createPrisma(process.env.DATABASE_URL ?? "");

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Project", "Environment", "Flag", "FlagState", "User", "Session", "Invite" CASCADE',
  );
}

// Conta de teste usada pelos testes (e só existe no banco de testes).
export const testAdmin = {
  name: "Admin de Teste",
  email: "admin@ffp.test",
  password: "senha-de-teste-123",
};

export function sessionCookie(res: { cookies: Array<{ name: string; value: string }> }) {
  const cookie = res.cookies.find((c) => c.name === "ffp_session");
  if (!cookie) {
    throw new Error("a resposta não criou o cookie de sessão");
  }
  return `ffp_session=${cookie.value}`;
}

export type AuthedInject = (options: InjectOptions) => Promise<LightMyRequestResponse>;

// Cria o primeiro usuário (o banco precisa estar vazio) e devolve um inject que
// já manda o cookie de sessão dele.
export async function signUpAdmin(app: FastifyInstance): Promise<AuthedInject> {
  const res = await app.inject({ method: "POST", url: "/auth/setup", payload: testAdmin });
  if (res.statusCode !== 201) {
    throw new Error(`o primeiro acesso falhou: ${res.statusCode} ${res.body}`);
  }
  const cookie = sessionCookie(res);
  return (options: InjectOptions) =>
    app.inject({ ...options, headers: { ...options.headers, cookie } });
}
