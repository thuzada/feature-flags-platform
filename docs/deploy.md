# Deploy no Render + Neon

Tudo no plano gratuito, sem cartão:

| Peça | Onde | Por quê |
| --- | --- | --- |
| API + painel (uma imagem Docker) | Render, Web Service | Mesmo endereço para os dois: o cookie de sessão funciona sem CORS |
| Redis (avisos em tempo real) | Render, Key Value | Rede interna do Render, sem acesso pela internet |
| Postgres | Neon | O Postgres gratuito do Render é apagado depois de 30 dias |

A configuração do Render está em [`render.yaml`](../render.yaml) e a imagem em [`Dockerfile`](../Dockerfile).
A cada deploy, o contêiner aplica as migrações pendentes (`prisma migrate deploy`) antes de subir a API.

## 1. Postgres no Neon

1. Crie uma conta em [neon.tech](https://neon.tech) e um projeto. Região: **AWS US East 2 (Ohio)**, a mesma do Render.
2. Em **Connect**, desligue **Connection pooling** e copie a connection string.
   Ela tem este formato: `postgresql://usuario:senha@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require`.
   Use a conexão direta (sem `-pooler` no endereço): as migrações do Prisma não funcionam pelo pooler.

## 2. Aplicação e Redis no Render

1. Crie uma conta em [render.com](https://render.com) entrando com o GitHub.
2. **New → Blueprint**, escolha o repositório `feature-flags-platform` e confirme.
3. O Render lê o `render.yaml` e pede o valor de `DATABASE_URL`: cole a connection string do Neon.
4. Clique em **Apply**. O primeiro build leva alguns minutos.

## 3. Primeiro acesso

**Faça isso logo depois do deploy.** Enquanto não houver nenhum usuário, quem abrir o site primeiro vira o administrador.

1. Abra o endereço do serviço (`https://feature-flags-xxxx.onrender.com`).
2. Crie a conta de administrador.
3. Para chamar o resto da equipe, use **Equipe → Gerar link de convite**.

Se alguém chegar antes de você, apague os usuários no **SQL Editor** do Neon (`TRUNCATE "User" CASCADE;`) e faça o primeiro acesso de novo.

## 4. Usar o SDK

A página de cada projeto mostra as chaves de SDK e um exemplo com o endereço certo. A API fica em `/api`:

```ts
const flags = new FlagsClient({
  sdkKey: "ffp_sdk_...",
  baseUrl: "https://feature-flags-xxxx.onrender.com/api",
  streaming: true,
});
```

## Variáveis de ambiente

| Variável | Valor em produção |
| --- | --- |
| `DATABASE_URL` | Connection string do Neon (você informa) |
| `REDIS_URL` | Preenchida pelo Render a partir do Key Value |
| `NODE_ENV` | `production` (definida no `Dockerfile`): liga o cookie `Secure` e o `trustProxy` |
| `DASHBOARD_DIR` | Pasta do build do painel (definida no `Dockerfile`) |
| `PORT` | Definida pelo Render |

## Limites do plano gratuito

- **O serviço dorme** depois de 15 minutos sem acessos. A próxima visita leva cerca de um minuto para acordá-lo. Ao dormir, as conexões de streaming dos SDKs caem; os SDKs reconectam sozinhos e continuam com o polling enquanto isso.
- **O Redis gratuito não guarda dados em disco.** Aqui isso não importa: ele só repassa avisos de mudança (Pub/Sub), e as flags ficam no Postgres.
- **Neon gratuito:** 0,5 GB de armazenamento, de sobra para um projeto de portfólio.

## Testar a imagem no seu PC

Com o Postgres e o Redis do `docker compose` rodando:

```powershell
docker build -t feature-flags .
```

```powershell
docker run --rm -p 8080:3000 -e DATABASE_URL="postgresql://ffp:ffp@host.docker.internal:5434/ffp" -e REDIS_URL="redis://host.docker.internal:6380" -e NODE_ENV=development feature-flags
```

Depois abra `http://localhost:8080`. O `NODE_ENV=development` desliga o cookie `Secure`, que o navegador recusaria sem HTTPS.
