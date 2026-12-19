import Fastify from "fastify";

export function buildApp(
  options: {
    logger?: boolean;
  } = {},
) {
  const app = Fastify({ logger: options.logger ?? false });

  app.get("/health", async ()=>{
    return { status: "ok" };
  });
  
  return app 
}
