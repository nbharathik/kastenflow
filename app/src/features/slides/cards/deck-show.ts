// Presenting, rehearsing and exporting a deck from its card, without opening it: the show, the presenter's window and the files are the
// editor's own. The deck is taken as it is in its file, after what an open editor has still to write.

import type { EditorSession } from "@kasten-slides/react";
import { create } from "zustand";

import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { tell } from "../deck-bulk";
import type { ExportFormat } from "../deck-export";
import { type SlideSpot, turnTo } from "./open-at";

/** Goes up when a show is over: a rehearsal may have been kept. */
export const useShowsOver = create<{ count: number }>()(() => ({ count: 0 }));

const say = (message: string, how?: "failed") => useWorkspace.getState().toast(message, how);
const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const parts = async () => {
  const [slides, engine, host] = await Promise.all([import("@kasten-slides/react"), import("@kasten-slides/wasm"), import("../kasten-host")]);
  await engine.loadSlides();
  return { slides, engine, kastenHost: host.kastenHost };
};

/** The deck in memory. Nothing done with it here is written to its file. */
async function sessionOf(client: VaultClient, path: string, onOver: () => void): Promise<EditorSession> {
  await flushPath(path);
  const [{ slides, engine, kastenHost }, file] = await Promise.all([parts(), client.deck(path)]);
  const usual = kastenHost(client, path, file.hash, say);
  return new slides.EditorSession(engine.DeckEngine.open(file.text), {
    ...usual,
    save: async () => ({ status: "saved" }),
    async willPresent(deck) {
      const finished = await usual.willPresent?.(deck);
      return () => {
        finished?.();
        // A moment later: the show still says at which slide it ended.
        setTimeout(onOver, 0);
      };
    },
  });
}

let starting = false;

async function show(path: string, spot: SlideSpot | null, rehearse: boolean): Promise<void> {
  const { client } = useWorkspace.getState();
  // Pressed twice, the first one is on its way.
  if (!client || starting) return;
  starting = true;
  let session: EditorSession | null = null;
  let shown = false;
  const over = () => {
    const ended = session;
    if (!ended || !shown) return;
    shown = false;
    const at = ended.deck.slides.findIndex((slide) => slide.id === ended.state.slideId);
    // The deck goes on where the talk stopped, as when it is presented from the editor.
    if (at >= 0 && !rehearse) turnTo(path, { slide: ended.state.slideId, at });
    void ended.dispose();
    useShowsOver.setState(({ count }) => ({ count: count + 1 }));
  };
  try {
    session = await sessionOf(client, path, over);
    const { presentDeck, presenting, nothingToShow } = await import("@kasten-slides/react");
    if (presenting() || nothingToShow(session.deck) !== null) {
      const nothing = nothingToShow(session.deck);
      if (nothing !== null) say(nothing);
      await session.dispose();
      return;
    }
    if (spot && session.deck.slides.some((slide) => slide.id === spot.slide)) session.goTo(spot.slide);
    shown = true;
    await presentDeck(session, session.host, spot ? "current" : "start", rehearse ? { presenter: true, rehearse: true } : {});
  } catch (error) {
    shown = false;
    void session?.dispose();
    say(`${rehearse ? "Rehearsing" : "Presenting"} failed: ${words(error)}`, "failed");
  } finally {
    starting = false;
  }
}

/** Presents the deck, from its first slide or from `spot`. */
export const presentDeckAt = (path: string, spot: SlideSpot | null = null): Promise<void> => show(path, spot, false);

/** Rehearses the deck from its first slide: the presenter's window opens with the clock running. */
export const rehearseDeck = (path: string): Promise<void> => show(path, null, true);

/** Saves the deck as a PDF or a PowerPoint file in the Downloads folder, as for several picked at once. */
export async function exportDeck(deck: DeckInfo, format: ExportFormat): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  say(format === "pdf" ? "Making the PDF…" : "Making the PowerPoint file…");
  try {
    const { exportDecks } = await import("../deck-export");
    tell(await exportDecks(client, [deck], format, { signal: new AbortController().signal }));
  } catch (error) {
    say(`The export failed: ${words(error)}`, "failed");
  }
}
