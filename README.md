# Feature Flags Platform

Plataforma open source de **feature flags** e **configuração remota**: ligue e desligue funcionalidades em produção sem novo deploy, com lançamento gradual por percentual de usuários.

> 🚧 Em desenvolvimento ativo. Veja o [roadmap](#roadmap).

[![CI](https://github.com/thuzada/feature-flags-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/thuzada/feature-flags-platform/actions/workflows/ci.yml)

## Por que

Lançar uma funcionalidade nova para todos de uma vez é arriscado. Com feature flags você:

- libera para **10% dos usuários**, observa e aumenta aos poucos;
- **desliga em um clique** se algo der errado, sem rollback;
- usa **estados diferentes por ambiente** (desenvolvimento e produção).

Soluções comerciais como LaunchDarkly são caras. Este projeto é auto-hospedável e gratuito.

## Funcionalidades

- ✅ Projetos com ambientes `development` e `production`
- ✅ Flags com estado independente por ambiente
- ✅ Lançamento gradual por percentual, com **hash determinístico** (o mesmo usuário recebe sempre a mesma resposta)
- ✅ Chave de SDK por ambiente
- ✅ Valor padrão quando a flag não existe: o app do cliente nunca quebra
- ⏳ SDK em TypeScript com cache local e atualização em tempo real
- ⏳ Painel web

## Arquitetura

```
apps/
  api/        API REST (Fastify + Prisma + PostgreSQL)
packages/
  core/       Lógica de avaliação compartilhada entre API e SDK
  sdk/        Biblioteca instalada pelos clientes (em breve)
```

A regra que decide se uma flag está ligada fica no pacote `core` e é **a mesma** na API e no SDK. Assim, os dois nunca dão respostas diferentes.

### Como funciona o lançamento gradual

Cada usuário cai em um "balde" de 0 a 99, calculado por um hash (FNV-1a) da chave da flag com o id do usuário. Se o balde for menor que o percentual configurado, a flag está ligada para ele.

- **Consistente:** o mesmo usuário cai sempre no mesmo balde, então a experiência não muda a cada acesso.
- **Progressivo:** ao subir de 10% para 50%, quem já via a funcionalidade continua vendo.
- **Independente por flag:** como a chave da flag entra no hash, cada flag sorteia um grupo diferente de usuários.

## Stack

TypeScript · Node.js 22 · Fastify · Prisma · PostgreSQL · Redis · Zod · Vitest · Docker · pnpm workspaces

## Como rodar

Pré-requisitos: Node.js 22.12+, pnpm e Docker.

```bash
git clone https://github.com/thuzada/feature-flags-platform.git
cd feature-flags-platform
pnpm install
cp .env.example .env
docker compose up -d
docker compose exec postgres createdb -U ffp ffp_test
pnpm --filter @ffp/api db:migrate
pnpm --filter @ffp/api db:generate
pnpm --filter @ffp/api dev
```

A API sobe em `http://localhost:3000`.

> O PostgreSQL e o Redis usam as portas **5434** e **6380** para não conflitar com instalações locais.

## Testes

```bash
pnpm test        # 33 testes, incluindo integração com PostgreSQL real
pnpm typecheck
```

Os testes de integração rodam em um banco separado (`ffp_test`): as migrações são aplicadas antes da execução e os dados são apagados antes de cada teste.

## Exemplo de uso da API

```bash
# cria um projeto (já vem com development e production)
curl -X POST localhost:3000/projects -H "Content-Type: application/json" \
  -d '{"key":"delivery","name":"App Delivery"}'

# cria uma flag (nasce desligada em todos os ambientes)
curl -X POST localhost:3000/projects/delivery/flags -H "Content-Type: application/json" \
  -d '{"key":"novo-pagamento","name":"Novo pagamento"}'

# liga para 10% dos usuários em produção
curl -X PATCH localhost:3000/projects/delivery/flags/novo-pagamento/environments/production \
  -H "Content-Type: application/json" -d '{"enabled":true,"rolloutPercentage":10}'

# consulta a chave de SDK de cada ambiente
curl localhost:3000/projects/delivery

# o que o SDK recebe, usando a chave de produção
curl localhost:3000/sdk/flags -H "Authorization: Bearer ffp_sdk_..."
```

### Rotas

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/health` | Verificação de saúde |
| `POST` | `/projects` | Cria um projeto com os ambientes padrão |
| `GET` | `/projects/:key` | Detalhes do projeto e chaves de SDK |
| `POST` | `/projects/:projectKey/flags` | Cria uma flag |
| `GET` | `/projects/:projectKey/flags` | Lista as flags com o estado por ambiente |
| `PATCH` | `/projects/:projectKey/flags/:flagKey/environments/:envKey` | Liga, desliga ou altera o percentual |
| `GET` | `/sdk/flags` | Flags do ambiente da chave (`Authorization: Bearer`) |

## Roadmap

- [x] Avaliação de flags e lançamento gradual
- [x] API de gerenciamento e chaves de SDK
- [ ] SDK TypeScript resiliente (cache local, funciona com o servidor fora do ar)
- [ ] Atualização em tempo real (Server-Sent Events + Redis)
- [ ] Painel web (Vue 3)
- [ ] Autenticação, permissões e log de auditoria
- [ ] CI/CD e deploy público
- [ ] SDK em Python

> A API de gerenciamento ainda não tem autenticação. Não exponha publicamente até essa etapa do roadmap.

## Licença

[MIT](LICENSE)
