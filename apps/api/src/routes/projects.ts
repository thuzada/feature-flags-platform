import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db";

const createProjectBody = z.object({
  key: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "use apenas letras minúsculas, números e hífen"),
  name: z.string().min(1).max(100),
});

export function registerProjectRoutes(app: FastifyInstance, prisma: Db) {
  app.post("/projects", async (request, reply) => {
    const body = createProjectBody.parse(request.body);

    const project = await prisma.project.create({
      data: {
        key: body.key,
        name: body.name,
        environments: {
          create: [
            { key: "development", name: "Development" },
            { key: "production", name: "Production" },
          ],
        },
      },
      include: { environments: true },
    });

    return reply.status(201).send(project);
  });

  app.get<{ Params: { key: string } }>(
    "/projects/:key",
    async (request, reply) => {
      const project = await prisma.project.findUnique({
        where: { key: request.params.key },
        include: { environments: { orderBy: { key: "asc" } } },
      });

      if (project === null) {
        return reply.status(404).send({ error: "not_found" });
      }

      return project;
    },
  );

  app.get("/projects", async () => {
    return prisma.project.findMany({
      orderBy: [{ createdAt: "asc" }, { key: "asc" }],
      include: { _count: { select: { flags: true } } },
    });
  });
}
