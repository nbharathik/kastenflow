// Whether a question stays on this computer, and the programs on it that serve models and that the app can start
// again (Ollama, LM Studio), known by the address a provider has.

import type { ChatProvider } from "./types";

export type LocalServer = "ollama" | "lmstudio";

const PORTS: Readonly<Record<string, LocalServer>> = { "11434": "ollama", "1234": "lmstudio" };
const HERE: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);

/** Whether a provider answers without a connection: a server on this computer, unless Ollama only passes the
 * question on to its own servers, as it does for the models it names "…-cloud". */
export function answersOffline(provider: Pick<ChatProvider, "kind" | "baseUrl"> | undefined, model: string): boolean {
  if (provider?.kind !== "openai" || /[-:]cloud$/i.test(model.trim())) return false;
  try {
    const { hostname } = new URL(provider.baseUrl);
    return hostname === "localhost" || hostname === "[::1]" || /^127(\.\d+){3}$/.test(hostname);
  } catch {
    return false;
  }
}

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
