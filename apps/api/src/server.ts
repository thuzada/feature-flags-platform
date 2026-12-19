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
      throw new Error(`não consegui conectar no Redis em ${redisUrl}. Ele está rodando?`, {
        cause: error,
      });
    })
  : createMemoryEvents();

const prisma = createPrisma(databaseUrl);
const app = buildApp({
  prisma,
  events,
  logger: true,
  secureCookies: process.env.NODE_ENV === "production",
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
