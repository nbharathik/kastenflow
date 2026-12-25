// Where a question goes with a provider, in everyday words: the service by
// name, this computer, or the host of any other server.

import type { KeyedProvider, ProviderKind } from "../../../../chat/types";
import { presetOf } from "./presets";

export const isUrl = (url: string): boolean => /^https?:\/\/\S+$/.test(url.trim()) && hostOf(url) !== "";

/** The host an address names, without its port; "" when it is no address yet. */
export function hostOf(url: string): string {
  try {
    return new URL(url.trim()).hostname;
  } catch {
    return "";
  }
}

/** Whether an address is this computer itself. A name like "localhost.example.com" is not. */
export function onThisComputer(url: string): boolean {
  const host = hostOf(url);
  return host === "localhost" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);
}

/** Whether two addresses are the same server, for which one key is kept. */
export function sameServer(a: string, b: string): boolean {
  try {
    return new URL(a.trim()).origin === new URL(b.trim()).origin;
  } catch {
    return false;
  }
}

/** Ollama runs models named "…-cloud" or "…:cloud" on its own servers, although it is asked on this computer. */
const passedOn = (model: string) => /[-:]cloud$/i.test(model.trim());

/** One line on what is sent where. `keyed`: a key is typed or stored. */
export function whereLine(kind: ProviderKind, baseUrl: string, model: string, keyed: boolean): string {
  const preset = presetOf(kind, baseUrl);
  const kept = " The key stays in this computer's keychain.";
  if (onThisComputer(baseUrl)) {
    if (passedOn(model)) return "This model runs in the cloud: your question and the pages it needs are passed on to its servers.";
    return `Nothing leaves this computer.${keyed ? kept : ""}`;
  }
  if (preset.id === "openrouter") return `Your question and the pages it needs go to OpenRouter, which passes them on to the model's maker.${kept}`;
  if (preset.group === "key") return `Your question and the pages it needs go to ${preset.label}.${kept}`;
  return `Your question and the pages it needs go to ${hostOf(baseUrl) || "the server you name"}.${keyed ? kept : ""}`;
}

/** What a provider's row says: where it is, its model, and how its key stands. */
export function providerLine(provider: KeyedProvider): string {
  const preset = presetOf(provider.kind, provider.baseUrl);
  const here = onThisComputer(provider.baseUrl);
  const place = here ? "On this computer" : preset.group === "key" ? preset.label : hostOf(provider.baseUrl) || provider.baseUrl;
  const key = provider.hasKey ? "Key in this computer's keychain" : preset.group === "key" ? "Its key is missing" : here ? "No key needed" : "No key";
  return `${place} · ${provider.model} · ${key}`;
}
