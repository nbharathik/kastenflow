// The example keeps nothing, and that goes for what the window remembers too:
// its tabs, favourites, chats and settings. While it is open, `localStorage`
// is a copy in memory that starts with how this computer looks (theme, zoom,
// keys), so nothing done there reaches a person's own vaults or stays behind.
// main.tsx imports this before anything reads storage.

import { exampleOpen, leaveExample } from "./example";

/** What the example takes over from this computer: how the window looks, and its keys. */
const TAKEN = /^kasten\.(?:theme|keys|zoom(?:\..+)?)$/;

/** A storage in memory. Its keys are its own properties, as a browser's are. */
export function memoryStorage(start: Iterable<readonly [string, string]>): Storage {
  const kept = new Map(start);
  const methods = {
    getItem: (key: string) => kept.get(String(key)) ?? null,
    setItem: (key: string, value: string) => void kept.set(String(key), String(value)),
    removeItem: (key: string) => void kept.delete(String(key)),
    clear: () => kept.clear(),
    key: (at: number) => [...kept.keys()][at] ?? null,
  };
  return new Proxy(methods as Storage, {
    get: (target, name) => (name === "length" ? kept.size : typeof name === "string" && kept.has(name) && !(name in methods) ? kept.get(name) : Reflect.get(target, name)),
    set: (_, name, value) => (kept.set(String(name), String(value)), true),
    has: (target, name) => kept.has(String(name)) || name in target,
    deleteProperty: (_, name) => (kept.delete(String(name)), true),
    ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: (_, name) => (kept.has(String(name)) ? { value: kept.get(String(name)), writable: true, enumerable: true, configurable: true } : undefined),
  });
}

/** What the example's storage starts with. */
export function takenOver(real: Storage): [string, string][] {
  return Object.keys(real)
    .filter((key) => TAKEN.test(key))
    .map((key) => [key, real.getItem(key) ?? ""]);
}

if (exampleOpen()) {
  let start: [string, string][] = [];
  try {
    start = takenOver(localStorage);
  } catch {
    // Storage off: the example starts plain.
  }
  try {
    Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage(start) });
  } catch {
    // Storage that cannot be set aside would keep what the example must not: back to the first screen.
    leaveExample();
  }
}
