// The two windows of a talk in the desktop app, joined. Each says where it is whenever that changes, and the app's core
// (src-tauri/src/presenter.rs) passes what one says to the other, without reading it. The presenter's view is a window of its own,
// made by the core.

// The address a frame loads for a link a deck holds: the guard of the app is told these, not the links as typed. It comes with this
// file, after the window is up.
import { frameAddress } from "@kasten-slides/react/frame-address";
import { type PresentSync, linkOver } from "@kasten-slides/react/presenter-entry";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

/** The event the core passes a message on as. */
const EVENT = "kasten://present";

/**
 * The link of this window to the other one. It listens on this window alone (a global listener hears the words meant for the other
 * window too, and a window that did would jump back to an older place), and every word carries the name of the window that said it,
 * so a window drops its own.
 *
 * The core numbers the presenter's windows and says the number in its "bye". With `window` given, a "bye" with a number that is not
 * the one the window holds (it is a late word of an older window, or came before the number was known) is dropped, so it cannot
 * close the link of a newer window.
 */
export async function tauriLink(window?: { number: number | null }): Promise<PresentSync> {
  const handlers = new Set<(payload: unknown) => void>();
  const stop = await getCurrentWebviewWindow().listen<unknown>(EVENT, (event) => {
    if (window && isLateBye(event.payload, window.number)) return;
    for (const handler of [...handlers]) handler(event.payload);
  });
  return linkOver({
    // A word that could not be passed on is not said again: the show's next beat has the other window ask for what it lacks, and a deck
    // too large to pass on is told to that window by the core.
    send: (payload) => void invoke("presenter_post", { message: payload }).catch(() => {}),
    listen(handler) {
      handlers.add(handler);
      return () => void handlers.delete(handler);
    },
    close: stop,
  });
}

/** Whether `payload` is the core's "bye" for a window other than the one numbered `held`. */
function isLateBye(payload: unknown, held: number | null): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const { type, w } = payload as { type?: unknown; w?: unknown };
  return type === "bye" && typeof w === "number" && w !== held;
}

/** Opens the presenter's window for the deck at `path` and returns the link to it; null if it would not open. */
export async function openTauriPresenter(path: string): Promise<PresentSync | null> {
  let link: PresentSync | null = null;
  const window: { number: number | null } = { number: null };
  // The core shows the window that is open, or makes one, and says its number.
  const show = async (): Promise<void> => {
    const number = await invoke<number | undefined>("open_presenter", { deckPath: path });
    window.number = typeof number === "number" ? number : null;
  };
  try {
    // Listening comes first, so that nothing the new window says is missed.
    link = await tauriLink(window);
    await show();
    return {
      ...link,
      front: () =>
        show().then(
          () => true,
          () => false,
        ),
    };
  } catch {
    link?.close();
    return null;
  }
}

/** Lets the frames of a presentation load the pages the deck embeds (the core refuses every other address); an empty list ends it. */
export async function allowEmbeds(urls: string[]): Promise<void> {
  // Without the list the core refuses the embedded pages, which the slide then shows as blank frames.
  await invoke("allow_embeds", { urls }).catch(() => {});
}

/**
 * The addresses of the pages a deck embeds, at any depth, as the frames load them: a YouTube watch link is its player, so the core is
 * told the player's address and not the link as it was typed (the core adds the helper addresses of a known site itself).
 */
export function embeddedPages(value: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else if (node !== null && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record.type === "embed" && typeof record.url === "string") {
        const framed = frameAddress(record as { url: string });
        if (framed) found.add(framed.url);
      }
      for (const inner of Object.values(record)) walk(inner);
    }
  };
  walk(value);
  return [...found];
}
