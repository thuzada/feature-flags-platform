export type FlagsChangedListener = (environmentId: string) => void;

// Barramento de avisos "as flags deste ambiente mudaram".
// O aviso só diz qual ambiente mudou: quem escuta lê o estado atual no banco.
export interface FlagEvents {
  publish(environmentId: string): Promise<void>;
  subscribe(listener: FlagsChangedListener): () => void;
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
  };
}
