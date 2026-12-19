import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db";
import type { FlagEvents } from "../events";

const createFlagBody = z.object({
  key: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "use apenas letras minúsculas, números e hífen"),
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
});

const updateStateBody = z
  .object({
    enabled: z.boolean().optional(),
    rolloutPercentage: z.number().int().min(0).max(100).nullable().optional(),
  })
  .refine(
    (body) => body.enabled !== undefined || body.rolloutPercentage !== undefined,
    { message: "informe enabled e/ou rolloutPercentage" },
  );

type ProjectParams = { projectKey: string };
type StateParams = { projectKey: string; flagKey: string; envKey: string };

export function registerFlagRoutes(app: FastifyInstance, prisma: Db, events: FlagEvents) {
  // A mudança já está salva no banco quando o aviso sai. Se o aviso falhar,
  // só registramos no log: o polling do SDK pega a mudança mesmo assim.
  async function notify(log: FastifyBaseLogger, environmentIds: string[]) {
    try {
      await Promise.all(environmentIds.map((id) => events.publish(id)));
    } catch (error) {
      log.error(error, "falha ao avisar mudança de flags");
    }
  }

  app.post<{ Params: ProjectParams }>("/projects/:projectKey/flags", async (request, reply) => {
    const body = createFlagBody.parse(request.body);

    const project = await prisma.project.findUnique({
      where: { key: request.params.projectKey },
      include: { environments: true },
    });
    if (project === null) {
      return reply.status(404).send({ error: "not_found" });
    }

    const flag = await prisma.flag.create({
      data: {
        key: body.key,
        name: body.name,
        description: body.description,
        projectId: project.id,
        states: {
          create: project.environments.map((env) => ({ environmentId: env.id })),
        },
      },
      include: { states: { include: { environment: { select: { key: true } } } } },
    });

    await notify(request.log, project.environments.map((env) => env.id));
    return reply.status(201).send(flag);
  });

  app.get<{ Params: ProjectParams }>("/projects/:projectKey/flags", async (request, reply) => {
    const project = await prisma.project.findUnique({
      where: { key: request.params.projectKey },
    });
    if (project === null) {
      return reply.status(404).send({ error: "not_found" });
    }

    return prisma.flag.findMany({
      where: { projectId: project.id },
      include: { states: { include: { environment: { select: { key: true } } } } },
      orderBy: { createdAt: "asc" },
    });
  });

  app.patch<{ Params: StateParams }>(
    "/projects/:projectKey/flags/:flagKey/environments/:envKey",
    async (request, reply) => {
      const body = updateStateBody.parse(request.body);
      const { projectKey, flagKey, envKey } = request.params;

      const state = await prisma.flagState.findFirst({
        where: {
          flag: { key: flagKey, project: { key: projectKey } },
          environment: { key: envKey },
        },
      });
      if (state === null) {
        return reply.status(404).send({ error: "not_found" });
      }

      const updated = await prisma.flagState.update({
        where: {
          flagId_environmentId: { flagId: state.flagId, environmentId: state.environmentId },
        },
        data: {
          enabled: body.enabled,
          rolloutPercentage: body.rolloutPercentage,
        },
      });

      await notify(request.log, [state.environmentId]);
      return updated;
    },
  );
}