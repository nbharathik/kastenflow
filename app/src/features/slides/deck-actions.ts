import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { inWindow } from "../../lib/api";
import { useShell } from "../../lib/store";
import type { VaultClient } from "../../lib/vault/types";
import { goSteps } from "../workspace/step";
import { useWorkspace } from "../workspace/store";
import { canGoBack, currentTab } from "../workspace/tabs";
import { flushPath } from "../workspace/page/open-page";
import { goToSlides } from "./return-to-slides";
import { useSlideNumbers } from "./slide-numbers-state";

/** The desktop window goes full screen with the editor, and back with it. A refusal changes nothing: the editor still covers the app's window. */
export async function setWindowFullScreen(on: boolean): Promise<void> {
  if (!inWindow()) return;
  try {
    const win = getCurrentWindow();
    // Already as asked (the person put the window there themselves): leave it as it is when the editor goes.
    if ((await win.isFullscreen()) === on) return;
    await win.setFullscreen(on);
  } catch {
    // Not allowed here.
  }
}

/** Gives the deck at `path` another name: its title changes, and the file keeps its own. */
export async function renameDeck(client: VaultClient, path: string, title: string): Promise<void> {
  const name = title.trim();
  if (!name) return;
  // It may be open, with edits that are not in its file yet.
  await flushPath(path);
  const [file] = await Promise.all([client.deck(path), loadSlides()]);
  const engine = DeckEngine.open(file.text);
  try {
    if (engine.deck.title === name) return;
    engine.apply("set_title", { title: name });
    const saved = await client.saveDeck(path, engine.save(), file.hash);
    if (saved.status === "conflict") throw new Error("The deck changed while you were renaming it. Try again.");
  } finally {
    engine.dispose();
  }
}

/** Saves a copy of the deck at `path`, every slide of it, under `title` and with an id of its own, in the same project; answers its path. */
export async function duplicateDeck(client: VaultClient, path: string, title: string, project: string | null | undefined): Promise<string> {
  await flushPath(path);
  const [file] = await Promise.all([client.deck(path), loadSlides()]);
  const engine = DeckEngine.fromTemplate(file.text, title.trim(), true);
  try {
    // The copy's slides carry the marks of the scripts that made them: the scripts saved beside the deck are copied beside the copy.
    return await client.createDeck(title.trim(), project ?? null, engine.save(), path);
  } finally {
    engine.dispose();
  }
}

/** Back from a deck: to the page the person came from, or to the list of decks in this tab. */
function back(): void {
  const { layout, go } = useWorkspace.getState();
  if (canGoBack(layout, currentTab(layout))) goSteps("back");
  else go({ view: "slides" });
}

/**
 * What the editor calls on the app: Back goes where the person came from. Home goes to the Slides home, which opens in a tab of its own so this deck stays open (its tab
 * brings it back). Shortcuts opens the app's sheet of all keys. Slide numbers opens the app's dialog for the numbers of every deck, which the editor's Master dialog links to (a
 * deck holds no setting for them). Full screen takes the desktop window full screen too. One object, so the editor is not given the
 * actions again on every draw.
 */
export const DECK_ACTIONS = {
  close: () => back(),
  home: () => goToSlides(),
  shortcuts: () => useShell.getState().setShortcuts(true),
  slideNumbers: () => useSlideNumbers.getState().show(),
  fullScreen: (on: boolean) => setWindowFullScreen(on),
};
