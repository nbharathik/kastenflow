/**
 * Hears what Rust says to this window. A plain `listen` also hears what is
 * said to the other windows, so one closing would close them all.
 */
import { listen, type EventCallback, type UnlistenFn } from "@tauri-apps/api/event";

type Internals = { metadata?: { currentWindow?: { label?: string } } };

export function listenHere<T>(event: string, heard: EventCallback<T>): Promise<UnlistenFn> {
  const label = (window as { __TAURI_INTERNALS__?: Internals }).__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
  return label ? listen<T>(event, heard, { target: label }) : listen<T>(event, heard);
}
