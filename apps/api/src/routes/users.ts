import type { FastifyInstance } from "fastify";
import { hashToken, newToken } from "../auth/session";
import type { Db } from "../db";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function registerUserRoutes(app: FastifyInstance, prisma: Db) {
  app.get("/users", async () => {
    return prisma.user.findMany({
      select: { id: true, email: true, name: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  });

  // Gera um link de convite de uso único. O token só aparece nesta resposta:
  // no banco fica apenas o hash dele.
  app.post("/invites", async (request, reply) => {
    const token = newToken();
    const invite = await prisma.invite.create({
      data: {
        id: hashToken(token),
        createdById: request.user!.id,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
    return reply.status(201).send({ token, expiresAt: invite.expiresAt });
  });
}
