import { createPrisma } from "../src/db";

export const prisma = createPrisma(process.env.DATABASE_URL ?? "");

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Project", "Environment", "Flag", "FlagState" CASCADE',
  );
}