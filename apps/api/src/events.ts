import { Redis } from "ioredis";

export type FlagsChangedListener = (environmentId: string) => void;

// Barramento de avisos "as flags deste ambiente mudaram".
// O aviso só diz qual ambiente mudou: quem escuta lê o estado atual no banco.
export interface FlagEvents {
  publish(environmentId: string): Promise<void>;
  subscribe(listener: FlagsChangedListener): () => void;
  close(): Promise<void>;
}

// Implementação em memória: serve para uma única instância da API e para os testes.
export function createMemoryEvents(): FlagEvents {
  const listeners = new Set<FlagsChangedListener>();

  return {
    async publish(environmentId) {
      for (const listener of listeners) {
        listener(environmentId);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async close() {
      listeners.clear();
    },
  };
}

export interface RedisEventsOptions {
  channel?: string;
  onError?: (error: unknown) => void;
}

// Implementação com Redis Pub/Sub: todas as instâncias da API publicam e escutam
// no mesmo canal, então um PATCH na instância A chega aos streams da instância B.
export async function createRedisEvents(
  url: string,
  options: RedisEventsOptions = {},
): Promise<FlagEvents> {
  const channel = options.channel ?? "ffp:flags-changed";
  const onError = options.onError ?? (() => {});

  // Uma conexão em modo "subscribe" não pode publicar, por isso são duas.
  // Sem fila offline, publicar com o Redis fora do ar falha na hora em vez de
  // deixar o PATCH esperando a reconexão.
  const publisher = new Redis(url, { lazyConnect: true, enableOfflineQueue: false });
  const subscriber = new Redis(url, { lazyConnect: true });
  publisher.on("error", onError);
  subscriber.on("error", onError);

  try {
    await Promise.all([publisher.connect(), subscriber.connect()]);
    await subscriber.subscribe(channel);
  } catch (error) {
    publisher.disconnect();
    subscriber.disconnect();
    throw error;
  }

  const listeners = new Set<FlagsChangedListener>();
  subscriber.on("message", (from: string, environmentId: string) => {
    if (from !== channel) {
      return;
    }
    for (const listener of listeners) {
      // Um erro aqui estouraria dentro do cliente Redis e derrubaria o processo.
      try {
        listener(environmentId);
      } catch (error) {
        onError(error);
      }
    }
  });

  return {
    async publish(environmentId) {
      await publisher.publish(channel, environmentId);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async close() {
      listeners.clear();
      await Promise.all([publisher.quit(), subscriber.quit()]);
    },
  };
}
