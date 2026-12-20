# @ffp/sdk

SDK JavaScript/TypeScript da [Feature Flags Platform](https://github.com/thuzada/feature-flags-platform).

- **Avalia as flags localmente:** `isEnabled()` não faz requisição nenhuma, responde da memória.
- **Recebe mudanças em tempo real** por streaming (Server-Sent Events). Se o stream cair, reconecta sozinho, e o polling continua como plano B.
- **Rollout percentual estável:** o mesmo `userId` sempre cai no mesmo grupo.
- **Sem dependências.** Funciona no Node 18+ (ESM e CommonJS), com tipos incluídos.

## Instalação

Ainda não publicado no npm. Para gerar o pacote, rode no repositório da plataforma:

```bash
pnpm --filter @ffp/sdk pack:local
```

O arquivo vai para `dist-packages/`. No seu projeto:

```bash
npm install /caminho/para/feature-flags-platform/dist-packages/ffp-sdk-0.1.0.tgz
```

## Uso

```ts
import { FlagsClient } from "@ffp/sdk";

const flags = new FlagsClient({
  sdkKey: process.env.FFP_SDK_KEY!, // chave do ambiente, no painel do projeto
  baseUrl: "https://feature-flags-a4he.onrender.com/api",
  streaming: true,
});

await flags.start(); // busca as flags antes de começar a responder

if (flags.isEnabled("novo-checkout", false, { userId: usuario.id })) {
  // versão nova
} else {
  // versão atual
}

// Ao desligar o servidor:
flags.close();
```

Com CommonJS: `const { FlagsClient } = require("@ffp/sdk");`.

**Use o SDK no servidor (backend).** A chave identifica um ambiente do seu projeto e não deve ir para o navegador.

## Opções

| Opção | Padrão | Para que serve |
| --- | --- | --- |
| `sdkKey` | obrigatória | Chave do ambiente (development, production…) |
| `baseUrl` | obrigatória | Endereço da API, terminando em `/api` |
| `streaming` | `false` | Recebe mudanças na hora, em vez de só a cada `refreshIntervalMs` |
| `refreshIntervalMs` | `30000` | Intervalo do polling, que roda sempre como plano B |
| `timeoutMs` | `5000` | Tempo máximo de cada busca das flags |
| `streamIdleTimeoutMs` | `60000` | Reconecta se o stream ficar esse tempo sem mandar nada |
| `onError` | — | Recebe erros de rede e da API (o SDK nunca lança exceção para você) |
| `fetch` | `globalThis.fetch` | Troca o `fetch`, por exemplo em testes |

## Como `isEnabled` decide

`isEnabled(flag, valorPadrao, contexto?)` segue esta ordem:

1. Se a flag não existe ou as flags ainda não carregaram, devolve `valorPadrao`.
2. Se a flag está desligada no ambiente, devolve `false`.
3. Se ela não tem rollout percentual, devolve `true`.
4. Com rollout percentual, liga só para essa porcentagem de usuários, sorteada de forma estável pelo `userId`. **Sem `userId` no contexto, devolve `false`**: sem saber quem é a pessoa, não dá para sortear.

Escolha o `valorPadrao` pensando no pior caso. Se a API estiver fora do ar quando o app subir, é esse valor que vale.

## Desenvolvimento

```bash
pnpm --filter @ffp/sdk test           # testes unitários
pnpm --filter @ffp/sdk check:package  # publint + attw: o package.json e os tipos estão certos?
pnpm --filter @ffp/sdk test:package   # instala o .tgz numa pasta vazia e usa como um projeto de fora
```
