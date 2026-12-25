// The services the provider form starts from. Each fills in the kind and the
// address; "Another server" leaves both to you. Servers on this computer speak
// the OpenAI-compatible API on their usual port.

import type { ProviderKind } from "../../../../chat/types";

export type PresetId = "anthropic" | "openai" | "openrouter" | "ollama" | "lmstudio" | "vllm" | "custom";

/** Where a service is, which decides what the form asks for first. */
export type PresetGroup = "key" | "here" | "other";

export interface Preset {
  id: PresetId;
  group: PresetGroup;
  /** Its short name, which a new provider takes. */
  label: string;
  /** What the choice says, when people know the service by another name too. */
  title?: string;
  kind: ProviderKind;
  baseUrl: string;
  /** The page where the person makes a key. */
  keyUrl?: string;
}

export const GROUPS: readonly { id: PresetGroup; label: string }[] = [
  { id: "key", label: "With a key" },
  { id: "here", label: "On this computer" },
  { id: "other", label: "Somewhere else" },
];

export const PRESETS: readonly Preset[] = [
  { id: "anthropic", group: "key", label: "Anthropic", title: "Anthropic (Claude)", kind: "anthropic", baseUrl: "https://api.anthropic.com", keyUrl: "https://console.anthropic.com/settings/keys" },
  { id: "openai", group: "key", label: "OpenAI", title: "OpenAI (ChatGPT models)", kind: "openai", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "openrouter", group: "key", label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys" },
  { id: "ollama", group: "here", label: "Ollama", kind: "openai", baseUrl: "http://localhost:11434/v1" },
  { id: "lmstudio", group: "here", label: "LM Studio", kind: "openai", baseUrl: "http://localhost:1234/v1" },
  { id: "vllm", group: "here", label: "vLLM", kind: "openai", baseUrl: "http://localhost:8000/v1" },
  { id: "custom", group: "other", label: "Another server", kind: "openai", baseUrl: "" },
];

export const presetById = (id: PresetId): Preset => PRESETS.find((p) => p.id === id)!;

const bare = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

/** The preset a provider matches by kind and address, else Another server. */
export function presetOf(kind: ProviderKind, baseUrl: string): Preset {
  const url = bare(baseUrl);
  return PRESETS.find((p) => p.id !== "custom" && p.kind === kind && bare(p.baseUrl) === url) ?? presetById("custom");
}

/** The preset's name, or the first free "Name 2", "Name 3"… */
export function freeName(label: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!used.has(label.toLowerCase())) return label;
  for (let n = 2; ; n++) if (!used.has(`${label} ${n}`.toLowerCase())) return `${label} ${n}`;
}
