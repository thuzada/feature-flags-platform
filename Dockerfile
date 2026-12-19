# Imagem de produção: a API (Fastify) servindo também o build do painel (Vue).

FROM node:22-slim

# O Prisma precisa do OpenSSL para rodar as migrações.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Usa a versão do pnpm fixada no package.json (campo packageManager).
RUN corepack enable

WORKDIR /app

# Primeiro só os manifestos: enquanto as dependências não mudam, o Docker
# reaproveita esta camada e o build fica bem mais rápido.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/core/package.json packages/core/
COPY packages/sdk/package.json packages/sdk/
RUN pnpm install --frozen-lockfile

COPY . .
# O "prisma generate" não conecta no banco, mas a config exige a variável:
# um valor fictício, só neste passo (o real vem do Render na hora de rodar).
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
  pnpm --filter @ffp/api db:generate \
  && pnpm --filter @ffp/dashboard build

ENV NODE_ENV=production
ENV DASHBOARD_DIR=/app/apps/dashboard/dist
ENV PORT=3000
EXPOSE 3000

# Não roda como root.
USER node
WORKDIR /app/apps/api

# A cada deploy: aplica as migrações pendentes e sobe a API. O "exec" faz o
# Node receber o SIGTERM do Render e desligar com calma (fecha streams e conexões).
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node --import tsx src/server.ts"]
