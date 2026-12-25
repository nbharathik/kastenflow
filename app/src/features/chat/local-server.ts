// The programs on this computer that serve models and that the app can start
// again (Ollama, LM Studio), known by the address a provider has.

import type { ChatProvider } from "./types";

export type LocalServer = "ollama" | "lmstudio";

const PORTS: Readonly<Record<string, LocalServer>> = { "11434": "ollama", "1234": "lmstudio" };
const HERE: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);

/** Which of them a provider's requests go to; null for any other server, or one on another computer. */
export function localServerOf(provider: Pick<ChatProvider, "kind" | "baseUrl"> | undefined): LocalServer | null {
  if (provider?.kind !== "openai") return null;
  try {
    const url = new URL(provider.baseUrl);
    return HERE.has(url.hostname) ? (PORTS[url.port] ?? null) : null;
  } catch {
    return null;
  }
}
