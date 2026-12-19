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
// Servidor falso com stream: o teste decide quando mandar eventos, derrubar a
// conexão ou recusar a chave.
function fakeStreamingServer(initialFlags: Record<string, object>) {
  const encoder = new TextEncoder();
  const streams: Array<{ send(text: string): void; end(): void; aborted: boolean }> = [];
  let streamStatus = 200;

  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/sdk/flags")) {
      return new Response(JSON.stringify({ flags: initialFlags }), { status: 200 });
    }
    streams.push(undefined as never);
    const index = streams.length - 1;
    if (streamStatus !== 200) {
      streams[index] = { send() {}, end() {}, aborted: false };
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: streamStatus });
    }

    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const handle = {
      aborted: false,
      send(text: string) {
        controller.enqueue(encoder.encode(text));
      },
      end() {
        controller.close();
      },
    };
    init?.signal?.addEventListener("abort", () => {
      handle.aborted = true;
      try {
        controller.error(init.signal?.reason);
      } catch {
        // o stream já tinha terminado
      }
    });
    streams[index] = handle;
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
  }) as typeof fetch;

  return {
    fetchFn,
    streams,
    refuseStream(status: number) {
      streamStatus = status;
    },
  };
}

function flagsEvent(flags: Record<string, object>) {
  return `event: flags\ndata: ${JSON.stringify({ flags })}\n\n`;
}

function createStreamingClient(
  server: ReturnType<typeof fakeStreamingServer>,
  onError = vi.fn(),
) {
  const client = new FlagsClient({
    sdkKey: "ffp_sdk_teste",
    baseUrl: "http://api.local",
    fetch: server.fetchFn,
    streaming: true,
    onError,
  });
  clients.push(client);
  return client;
}

describe("FlagsClient com streaming", () => {
  it("aplica as mudanças do stream na hora, sem esperar o polling", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(desligada);
    const onError = vi.fn();
    const client = createStreamingClient(server, onError);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);

    server.streams[0]?.send(": ping\n\n");
    server.streams[0]?.send("event: outra-coisa\ndata: {}\n\n");
    server.streams[0]?.send(flagsEvent(ligada));
    await vi.advanceTimersByTimeAsync(0);

    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it("junta um evento que chega quebrado em pedaços", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(desligada);
    const client = createStreamingClient(server);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);

    const event = flagsEvent(ligada);
    server.streams[0]?.send(event.slice(0, 10));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.isEnabled("novo-pagamento", false)).toBe(false);

    server.streams[0]?.send(event.slice(10));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("não abre o stream sem a opção streaming", async () => {
    const server = fakeStreamingServer(ligada);
    const client = new FlagsClient({
      sdkKey: "ffp_sdk_teste",
      baseUrl: "http://api.local",
      fetch: server.fetchFn,
    });
    clients.push(client);
    await client.start();

    expect(server.streams).toHaveLength(0);
  });

  it("reconecta depois que o servidor fecha o stream", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(desligada);
    const client = createStreamingClient(server);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);

    server.streams[0]?.end();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.streams).toHaveLength(2);

    server.streams[1]?.send(flagsEvent(ligada));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("avisa o erro e espera cada vez mais entre as tentativas", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(ligada);
    server.refuseStream(401);
    const onError = vi.fn();
    const client = createStreamingClient(server, onError);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.streams).toHaveLength(1);
    expect(onError).toHaveBeenCalledWith(new Error("a API respondeu 401"));

    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.streams).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(1_999);
    expect(server.streams).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.streams).toHaveLength(3);

    // As flags do polling continuam valendo enquanto o stream falha.
    expect(client.isEnabled("novo-pagamento", false)).toBe(true);
  });

  it("derruba e reabre um stream que ficou mudo", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(desligada);
    const onError = vi.fn();
    const client = createStreamingClient(server, onError);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.streams[0]?.aborted).toBe(true);
    expect(onError).toHaveBeenCalledWith(new Error("o stream ficou sem resposta"));

    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.streams).toHaveLength(2);
  });

  it("fecha o stream e para de reconectar depois do close", async () => {
    vi.useFakeTimers();
    const server = fakeStreamingServer(desligada);
    const onError = vi.fn();
    const client = createStreamingClient(server, onError);
    await client.start();
    await vi.advanceTimersByTimeAsync(0);

    client.close();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(server.streams[0]?.aborted).toBe(true);
    expect(server.streams).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
  });
});
