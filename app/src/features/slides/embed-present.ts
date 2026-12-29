// Presenting a deck from the page that shows it: the same presentation the
// Slides editor opens, over the whole window, with the desktop app's own hooks
// (the pages a deck embeds may load while it is presented, and the screen is
// the window's). No presenter's window: that is the editor's.

import { claimShow, nothingToShow, openPresentation, readControls, readMatte, readToolbar, showScreen, showScreens } from "@kasten-slides/react";
import { type Deck, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";
import { kastenHost } from "./kasten-host";

/** Opens a presentation of `deck` (the deck at `path`) from the slide at `start`. `onLeft` is told the last slide shown when it is over. */
export async function presentFrom(client: VaultClient, path: string, deck: Deck, start: number, notify: (message: string, how?: "failed") => void, onLeft?: (slide: string) => void): Promise<void> {
  const nothing = nothingToShow(deck);
  if (nothing !== null) {
    notify(nothing);
    return;
  }
  // One talk at a time: asking again must not make the app get ready (and hold the window) for a show that never opens.
  const release = claimShow();
  if (!release) return;
  try {
    await openShow(client, path, deck, start, notify, onLeft);
  } finally {
    release();
  }
}

/** Has the app get ready, then opens the show; when it cannot be opened the app is given everything back. */
async function openShow(client: VaultClient, path: string, deck: Deck, start: number, notify: (message: string, how?: "failed") => void, onLeft?: (slide: string) => void): Promise<void> {
  // No editor has loaded the engine for this deck: without it the code and the charts of a slide would come in after the rest, in front
  // of the audience.
  await loadSlides().catch(() => {});
  const host = kastenHost(client, path, "", notify);
  const moving = showScreens(host);
  const finished = await host.willPresent?.(deck);
  let close: (() => void) | undefined;
  // The show fills the screen from the start, and F gives it back and takes it again; the show ends with it when the person leaves
  // full screen another way.
  const screen = showScreen(host.fillScreen?.bind(host), () => close?.(), host.toggleFullScreen?.bind(host));
  try {
    await screen?.enter();
    const presentation = openPresentation({
      deck,
      start,
      imageUrl: (image) => host.imageUrl(image),
      // What the person chose in the slideshow options, as the editor's show reads them, and the screens the toolbar's menu offers.
      matte: readMatte(),
      controls: readControls(),
      toolbar: readToolbar(),
      ...(moving ? { screens: moving } : {}),
      // The vault's pages: the ones the deck embeds are read through the host, and a link to one opens its panel.
      pages: host,
      ...(screen ? { fullscreen: screen.toggle } : {}),
      onClosed: (slide) => {
        finished?.();
        screen?.release();
        if (slide !== null) onLeft?.(slide);
      },
    });
    close = presentation.close;
  } catch (error) {
    finished?.();
    screen?.release();
    throw error;
  }
}
