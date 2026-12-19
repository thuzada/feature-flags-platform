import { buildApp } from "./app";
import { createPrisma } from "./db";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL não definida. Copie o .env.example para .env");
}

const app = buildApp({ prisma: createPrisma(databaseUrl), logger: true });
const port = Number(process.env.PORT ?? 3000);

app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});