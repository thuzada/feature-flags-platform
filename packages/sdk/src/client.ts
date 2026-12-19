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
  fetch?: typeof fetch;
  onError?: (error: unknown) => void;
}

type FlagsResponse = { flags: Record<string, FlagDefinition> };

export class FlagsClient {
  private flags: Record<string, FlagDefinition> = {};
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly refreshIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: FlagsClientOptions) {
    this.refreshIntervalMs = options.refreshIntervalMs ?? 30_000;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async start(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => {
      void this.refresh();
    }, this.refreshIntervalMs);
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
    clearInterval(this.timer);
  }
}
