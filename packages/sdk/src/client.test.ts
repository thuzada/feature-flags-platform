import { afterEach, describe, expect, it, vi } from "vitest";
import { FlagsClient } from "./client";

type FakeResponse = { status: number; body: unknown } | "down" | "hang";

function fakeServer(initial: FakeResponse) {
  let current = initial;
  const requests: RequestInit[] = [];

  const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
    requests.push(init ?? {});
    if (current === "down") {
      throw new TypeError("fetch failed");
    }
    if (current === "hang") {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout")));
      });
    }
    return new Response(JSON.stringify(current.body), { status: current.status });
  }) as typeof fetch;

  return {
    fetchFn,
    requests,
    respond(next: FakeResponse) {
      current = next;
    },
  };
}

function flagsBody(flags: Record<string, object>) {
  return { status: 200, body: { flags } };
}

const ligada = { "novo-pagamento": { key: "novo-pagamento", enabled: true } };
const desligada = { "novo-pagamento": { key: "novo-pagamento", enabled: false } };

const clients: FlagsClient[] = [];

function createClient(server: ReturnType<typeof fakeServer>, onError = vi.fn()) {
  const client = new FlagsClient({
    sdkKey: "ffp_sdk_teste",
    baseUrl: "http://api.local",
    fetch: server.fetchFn,
    onError,
  });
  clients.push(client);
  return client;
}

afterEach(() => {
  clients.forEach((c) => c.close());
  clients.length = 0;
  vi.useRealTimers();
});

describe("FlagsClient", () => {
  it("usa as flags recebidas do servidor", async () => {
    const client = createClient(fakeServer(flagsBody(ligada)));
    await client.start();
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("envia a chave no cabeçalho Authorization", async () => {
    const server = fakeServer(flagsBody(ligada));
    await createClient(server).start();
    expect(server.requests[0]?.headers).toEqual({ Authorization: "Bearer ffp_sdk_teste" });
  });

  it("usa o valor padrão para flag desconhecida", async () => {
    const client = createClient(fakeServer(flagsBody(ligada)));
    await client.start();
    expect(client.isEnabled("nao-existe", true)).toBe(true);
  });

  it("aplica o percentual usando o userId", async () => {
    const client = createClient(
      fakeServer(
        flagsBody({
          todos: { key: "todos", enabled: true, rolloutPercentage: 100 },
          ninguem: { key: "ninguem", enabled: true, rolloutPercentage: 0 },
        }),
      ),
    );
    await client.start();
    expect(client.isEnabled("todos", false, { userId: "u1" })).toBe(true);
    expect(client.isEnabled("ninguem", true, { userId: "u1" })).toBe(false);
  });

  it("não quebra se o servidor estiver fora do ar na inicialização", async () => {
    const onError = vi.fn();
    const client = createClient(fakeServer("down"), onError);

    await expect(client.start()).resolves.toBeUndefined();
    expect(client.isEnabled("novo-pagamento", true)).toBe(true);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("mantém as últimas flags conhecidas quando o servidor cai", async () => {
    const server = fakeServer(flagsBody(ligada));
    const client = createClient(server);
    await client.start();

    server.respond("down");

    expect(await client.refresh()).toBe(false);
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("mantém as flags e avisa quando a API recusa a chave", async () => {
    const server = fakeServer(flagsBody(ligada));
    const onError = vi.fn();
    const client = createClient(server, onError);
    await client.start();

    server.respond({ status: 401, body: { error: "unauthorized" } });

    expect(await client.refresh()).toBe(false);
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
    expect(onError).toHaveBeenCalledWith(new Error("a API respondeu 401"));
  });

  it("desiste após o timeout sem travar o app", async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const client = createClient(fakeServer("hang"), onError);

    const started = client.start();
    await vi.advanceTimersByTimeAsync(5_000);
    await started;

    expect(client.isEnabled("novo-pagamento", false)).toBe(false);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("atualiza as flags periodicamente", async () => {
    vi.useFakeTimers();
    const server = fakeServer(flagsBody(desligada));
    const client = createClient(server);
    await client.start();

    server.respond(flagsBody(ligada));
    await vi.advanceTimersByTimeAsync(30_000);

    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("para de atualizar depois do close", async () => {
    vi.useFakeTimers();
    const server = fakeServer(flagsBody(ligada));
    const client = createClient(server);
    await client.start();

    client.close();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(server.requests).toHaveLength(1);
  });
});