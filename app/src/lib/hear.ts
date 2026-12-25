// Hearing what the desktop app tells this window. An event sent to one window
// also reaches every listener that did not say which window it is in, so with
// a page in a window of its own open, what is meant for one window ("write and
// close") would be done by all of them. A listener made here says it.

import { listen, type EventCallback, type UnlistenFn } from "@tauri-apps/api/event";

interface Internals {
  metadata?: { currentWebview?: { label?: string } };
}

/** The name the desktop app has for this window; undefined in a browser. */
const label = (): string | undefined => (globalThis as { __TAURI_INTERNALS__?: Internals }).__TAURI_INTERNALS__?.metadata?.currentWebview?.label;

/** Listens for `event` as it is sent to this window, or to all of them. */
export function hear<T>(event: string, heard: EventCallback<T>): Promise<UnlistenFn> {
  const target = label();
  return target === undefined ? listen<T>(event, heard) : listen<T>(event, heard, { target });
}
