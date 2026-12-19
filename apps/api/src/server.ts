import { buildApp } from "./app";
import { createPrisma } from "./db";
import { createMemoryEvents, createRedisEvents } from "./events";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL não definida. Copie o .env.example para .env");
}

// Com REDIS_URL, os avisos de mudança passam pelo Redis e funcionam com várias
// instâncias da API. Sem ela, ficam em memória (serve para uma instância só).
const redisUrl = process.env.REDIS_URL;
const events = redisUrl
  ? await createRedisEvents(redisUrl, {
      onError: (error) => console.error("[redis]", error),
    }).catch((error) => {
      // Sem a URL na mensagem: em produção ela pode ter senha.
      throw new Error("não consegui conectar no Redis (REDIS_URL). Ele está rodando?", {
        cause: error,
      });
    })
  : createMemoryEvents();

const prisma = createPrisma(databaseUrl);
const production = process.env.NODE_ENV === "production";
const app = buildApp({
  prisma,
  events,
  logger: true,
  // A API fica sempre em /api, igual no desenvolvimento e em produção.
  prefix: "/api",
  // No Docker o build do painel vem junto e a API serve os dois.
  dashboardDir: process.env.DASHBOARD_DIR,
  secureCookies: production,
  // Em produção há um proxy na frente (o do Render), que manda o IP real.
  trustProxy: production,
});
const port = Number(process.env.PORT ?? 3000);

if (!redisUrl) {
  app.log.warn("REDIS_URL não definida: avisos em tempo real só nesta instância");
}

app.addHook("onClose", async () => {
  await events.close();
  await prisma.$disconnect();
});

// Desliga com calma: fecha os streams, o Redis e o banco antes de sair.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}

app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
