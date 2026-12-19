// Leitor de Server-Sent Events para os testes: abre GET /sdk/stream com fetch,
// como um SDK faria, e devolve os eventos um a um.

export type SseEvent = { event: string; data: { flags: Record<string, unknown> } };

const openStreams: AbortController[] = [];

export async function openStream(baseUrl: string, authorization?: string) {
  const controller = new AbortController();
  openStreams.push(controller);

  const res = await fetch(`${baseUrl}/sdk/stream`, {
    headers: authorization ? { Authorization: authorization } : {},
    signal: controller.signal,
  });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  // Lê o próximo evento do stream, pulando os comentários (": ping").
  async function nextEvent(): Promise<SseEvent> {
    while (true) {
      const end = buffer.indexOf("\n\n");
      if (end !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (block.startsWith(":")) {
          continue;
        }
        const event = /^event: (.*)$/m.exec(block)?.[1] ?? "message";
        const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? "null");
        return { event, data };
      }
      const { value, done } = await reader.read();
      if (done) {
        throw new Error("o stream fechou");
      }
      buffer += value;
    }
  }

  return { status: res.status, headers: res.headers, nextEvent };
}

// Fecha os streams abertos pelo teste (usar no afterEach).
export function closeStreams() {
  openStreams.forEach((controller) => controller.abort());
  openStreams.length = 0;
}
