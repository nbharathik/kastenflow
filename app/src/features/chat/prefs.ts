// The provider and model used last, and the way changes were last chosen to
// reach the notes, which new chats start with. Preferences of this window, kept
// in the browser's storage like the panel's tab; stored values are checked,
// since anything may be there.

import { isAgentProvider } from "./agents/names";
import type { Learned } from "./capabilities";
import { isSet, readSettings } from "./settings";
import type { ChatProvider, GenerationSettings } from "./types";
import type { WriteChoice } from "./writes";

const KEY = "kasten.chat.model";
const WRITES_KEY = "kasten.chat.writes";
const SETTINGS_KEY = "kasten.chat.settings";
const EFFORT_KEY = "kasten.chat.effort";
/** How many models' settings (and findings) are kept. */
const KEPT = 40;

export interface ModelChoice {
  provider: string;
  model: string;
}

export function lastModel(): ModelChoice | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!saved || typeof saved !== "object") return null;
    const { provider, model } = saved as Record<string, unknown>;
    return typeof provider === "string" && provider && typeof model === "string" ? { provider, model } : null;
  } catch {
    return null;
  }
}

export function keepModel(choice: ModelChoice): void {
  // A coding agent is picked for one thread; it is not what new chats start with.
  if (isAgentProvider(choice.provider)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // New chats start with the first provider instead.
  }
}

/** How the changes of a new chat reach the notes: as it was last picked in a message box, else Ask first. */
export function lastWrites(): WriteChoice {
  try {
    const saved = localStorage.getItem(WRITES_KEY);
    return saved === "auto" || saved === "direct" ? saved : "ask";
  } catch {
    return "ask";
  }
}

/** Remembers a pick for new chats. Look only is for the one chat it was picked in: a new one that could change nothing would surprise. */
export function keepWrites(choice: WriteChoice): void {
  if (choice === "look") return;
  try {
    localStorage.setItem(WRITES_KEY, choice);
  } catch {
    // New chats ask first.
  }
}

const pairKey = (provider: string, model: string) => `${provider}\u0000${model}`;

/** A map kept in browser storage under `key`, read leniently: anything that
 * is not a plain object is nothing. */
function readMap(key: string): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Writes `map` with the newest `KEPT` entries (the last keys written). */
function writeMap(key: string, map: Record<string, unknown>): void {
  const keys = Object.keys(map);
  const kept = Object.fromEntries(keys.slice(Math.max(0, keys.length - KEPT)).map((k) => [k, map[k]]));
  try {
    localStorage.setItem(key, JSON.stringify(kept));
  } catch {
    // The next chat starts from the provider's defaults instead.
  }
}

/** The settings last used with `model` at `provider`, which a new chat with
 * it starts from; none when nothing was kept. */
export function savedSettings(provider: string, model: string): GenerationSettings {
  return readSettings(readMap(SETTINGS_KEY)[pairKey(provider, model)]);
}

/** Remembers the settings used with `model` at `provider`; nothing set forgets them. */
export function keepSettings(provider: string, model: string, settings: GenerationSettings): void {
  const map = readMap(SETTINGS_KEY);
  const key = pairKey(provider, model);
  delete map[key];
  if (isSet(settings)) map[key] = settings;
  writeMap(SETTINGS_KEY, map);
}

/** What this computer found out about `model` taking a reasoning effort. */
export function learnedEffort(provider: string, model: string): Learned | null {
  const found = readMap(EFFORT_KEY)[pairKey(provider, model)];
  return found === "works" || found === "refused" ? found : null;
}

/** Remembers that `model` takes a reasoning effort, or does not. */
export function learnEffort(provider: string, model: string, found: Learned): void {
  const map = readMap(EFFORT_KEY);
  const key = pairKey(provider, model);
  delete map[key];
  map[key] = found;
  writeMap(EFFORT_KEY, map);
}

/** The provider and model a thread uses: its own choice while that provider
 * exists, else the last one used, else the first provider's; null when no
 * provider is set up. An empty model means the provider's own. */
export function modelFor(thread: { provider: string | null; model: string | null }, providers: readonly ChatProvider[] | null, last: ModelChoice | null = lastModel(), agents = false): ModelChoice | null {
  // The coding agents (Claude Code, OpenCode) are a thread's own choice, in the chat only: the page editor,
  // brainstorms and the rest ask a model, and never fall back to one of them.
  const pool = agents ? providers : (providers?.filter((p) => !isAgentProvider(p.name)) ?? null);
  if (!pool || pool.length === 0) return null;
  const pick = (name: string | null | undefined) => (name ? pool.find((p) => p.name === name) : undefined);
  const own = pick(thread.provider);
  if (own) return { provider: own.name, model: thread.model?.trim() || own.model };
  // A model that was used last is one the person set up; an agent is chosen for a thread, never inherited.
  const kept = isAgentProvider(last?.provider) ? undefined : pick(last?.provider);
  if (kept) return { provider: kept.name, model: last!.model.trim() || kept.model };
  // With no provider at all, a chat falls to an agent that is installed.
  const first = pool.find((p) => !isAgentProvider(p.name)) ?? pool.find((p) => p.hasKey);
  return first ? { provider: first.name, model: first.model } : null;
}

/** `modelFor` for the chat's own views, where a coding agent can be the choice. */
export const chatModelFor = (thread: { provider: string | null; model: string | null }, providers: readonly ChatProvider[] | null): ModelChoice | null => modelFor(thread, providers, lastModel(), true);
