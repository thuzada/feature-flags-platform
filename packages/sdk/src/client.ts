import {
  isEnabled,
  type EvaluationContext,
  type FlagDefinition,
} from "@ffp/core";

export interface FlagsClientOptions {
  sdkKey: string;
  baseUrl: string;
  refreshIntervalMs?: number;
  timeoutMs?: number;
  // Recebe as mudanças na hora por um stream (Server-Sent Events).
  // O polling continua rodando como plano B.
  streaming?: boolean;
  // Sem nenhum dado (nem o ping do servidor) por esse tempo, o stream é
  // considerado morto e o cliente reconecta.
  streamIdleTimeoutMs?: number;
  fetch?: typeof fetch;
  onError?: (error: unknown) => void;
}

type FlagsResponse = { flags: Record<string, FlagDefinition> };

const MAX_RECONNECT_DELAY_MS = 30_000;

export class FlagsClient {
  private flags: Record<string, FlagDefinition> = {};
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly refreshIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly streamIdleTimeoutMs: number;
  private readonly fetchFn: typeof fetch;

  private closed = false;
  private stream: AbortController | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private wakeUp: (() => void) | undefined;

  constructor(private readonly options: FlagsClientOptions) {
    this.refreshIntervalMs = options.refreshIntervalMs ?? 30_000;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.streamIdleTimeoutMs = options.streamIdleTimeoutMs ?? 60_000;
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async start(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => {
      void this.refresh();
    }, this.refreshIntervalMs);

    if (this.options.streaming) {
      void this.runStream();
    }
  }

  async refresh(): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await this.fetchFn(`${this.options.baseUrl}/sdk/flags`, {
        headers: { Authorization: `Bearer ${this.options.sdkKey}` },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`a API respondeu ${res.status}`);
      }
      const body = (await res.json()) as FlagsResponse;
      this.flags = body.flags;
      return true;
    } catch (error) {
      this.options.onError?.(error);
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  isEnabled(
    flagKey: string,
    defaultValue: boolean,
    context?: EvaluationContext,
  ): boolean {
    return isEnabled(this.flags[flagKey], defaultValue, context);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.reconnectTimer);
    this.stream?.abort();
    this.wakeUp?.();
  }

  // Mantém o stream aberto: se cair, espera e reconecta, com espera crescente
  // (1s, 2s, 4s... até 30s) para não martelar uma API que está com problema.
  private async runStream(): Promise<void> {
    let failures = 0;

    while (!this.closed) {
      try {
        await this.readStream(() => {
          failures = 0;
        });
      } catch (error) {
        if (this.closed) {
          return;
        }
        this.options.onError?.(error);
      }
      if (this.closed) {
        return;
      }

      failures++;
      await this.sleep(Math.min(1_000 * 2 ** (failures - 1), MAX_RECONNECT_DELAY_MS));
    }
  }

  private async readStream(onFlags: () => void): Promise<void> {
    const controller = new AbortController();
    this.stream = controller;

    let idle: ReturnType<typeof setTimeout> | undefined;
    const resetIdle = () => {
      clearTimeout(idle);
      idle = setTimeout(
        () => controller.abort(new Error("o stream ficou sem resposta")),
        this.streamIdleTimeoutMs,
      );
    };

    try {
      resetIdle();
      const res = await this.fetchFn(`${this.options.baseUrl}/sdk/stream`, {
        headers: { Authorization: `Bearer ${this.options.sdkKey}` },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`a API respondeu ${res.status}`);
      }
      if (res.body === null) {
        throw new Error("a API respondeu sem corpo");
      }

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          return;
        }
        resetIdle();
        buffer += value.replace(/\r\n?/g, "\n");

        let end = buffer.indexOf("\n\n");
        while (end !== -1) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (this.handleEvent(block)) {
            onFlags();
          }
          end = buffer.indexOf("\n\n");
        }
      }
    } finally {
      clearTimeout(idle);
    }
  }

  // Processa um bloco do stream. Devolve true se recebeu flags novas.
  private handleEvent(block: string): boolean {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        data.push(line.slice("data:".length).trimStart());
      }
    }
    if (event !== "flags" || data.length === 0) {
      return false;
    }

    try {
      const body = JSON.parse(data.join("\n")) as FlagsResponse;
      this.flags = body.flags;
      return true;
    } catch (error) {
      this.options.onError?.(error);
      return false;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.wakeUp = resolve;
      this.reconnectTimer = setTimeout(resolve, ms);
    });
  }
}
