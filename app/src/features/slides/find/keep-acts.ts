// What the dialogs and lists do: each does one thing, says what it did, and offers to take it back.

import { useWorkspace } from "../../workspace/store";
import { forgetPath } from "../../workspace/tabs";
import type { UndoAction } from "../../workspace/undo";
import type { VaultClient } from "../../../lib/vault/types";
import { bringBack, newDeckFromVersion } from "./bring-back";
import { type CopyLook, type CopyTarget, copySlides } from "./copy-slides";
import { type GivenVersion, keepGiven } from "./given";
import { type KeptSlide, keepSlides, renameKept, takeOutKept } from "./kept";
import { openDeck } from "./open-decks";
import type { SlideRef } from "./slide-ref";
import { slidesWord } from "./words";

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Does `act`; what went wrong is said after `failed`, with "Try again" where the act stands on its own. */
async function doing(failed: string, act: (client: VaultClient) => Promise<void>, again?: () => unknown): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    await act(client);
    return true;
  } catch (error) {
    toast(`${failed}: ${reasonOf(error)}`, { failed: true, ...(again ? { again } : {}) });
    return false;
  }
}

const say = (text: string, undo: UndoAction, open?: () => void): void => useWorkspace.getState().toast(text, { action: { label: "Undo", ...undo }, ...(open ? { also: { label: "Open", run: open } } : {}) });

/** The undo of a deck that was made: its tab, if it was opened, steps back too. */
const closing = (path: string, undo: UndoAction): UndoAction => ({
  ...undo,
  run: async (tell) => {
    const done = await undo.run(tell);
    useWorkspace.setState((s) => ({ layout: forgetPath(s.layout, path) }));
    return done;
  },
});

/** Opens a deck; one that is open already comes forward. */
const show = (path: string) => (): void => useWorkspace.getState().openPath(path, "tab");

export const copyTo = (slides: readonly SlideRef[], target: CopyTarget, title: string, look: CopyLook): Promise<boolean> =>
  doing("Could not copy the slides", async (client) => {
    const { path, slides: made, undo } = await copySlides(client, slides, target, look);
    say(`Copied ${slidesWord(made.length)} to “${title}”`, "newDeck" in target ? closing(path, undo) : undo, show(path));
  });

/** Keeps slides for use again, one of them under `name`, the others under their titles. */
export const keep = (slides: readonly SlideRef[], name?: string): Promise<boolean> =>
  doing("Could not keep the slides for use again", async (client) => {
    const { slides: kept, path, undo } = await keepSlides(client, slides, [name]);
    say(kept.length === 1 ? "Kept the slide for use again" : `Kept ${slidesWord(kept.length)} for use again`, undo, show(path));
  });

/** Puts kept slides after `after` in the deck that is open in an editor, and shows them. The editor's own undo takes them out. */
export const insertKept = (slides: readonly SlideRef[], path: string, after: string, look: CopyLook = "deck"): Promise<boolean> =>
  doing("Could not insert the slides", async (client) => {
    const { slides: made } = await copySlides(client, slides, { deck: path }, look, { after });
    openDeck(path)?.selectSlides(made);
  });

export const rename = (kept: KeptSlide, to: string): Promise<boolean> =>
  doing("Could not rename the kept slide", async (client) => {
    const undo = await renameKept(client, kept, to);
    if (undo) say(`Renamed to “${to.trim()}”`, undo);
  });

export const takeOut = (kept: readonly KeptSlide[]): Promise<boolean> =>
  doing("Could not take the slides out", async (client) => {
    const [first] = kept;
    if (!first) return;
    const undo = await takeOutKept(client, first.ref.deck, kept.map((one) => one.ref.slide));
    say(kept.length === 1 ? `Took “${first.name}” out of the kept slides` : `Took ${slidesWord(kept.length)} out of the kept slides`, undo);
  });

export const keepVersion = (path: string, name: string): Promise<boolean> =>
  doing(
    "Could not keep this version",
    async (client) => {
      await keepGiven(client, path, name);
      useWorkspace.getState().toast(`Kept this version as “${name.trim()}”`);
    },
    () => keepVersion(path, name),
  );

export const bringVersionBack = (path: string, version: GivenVersion): Promise<boolean> =>
  doing("Could not bring the version back", async (client) => say(`The deck is again as in “${version.name}”`, await bringBack(client, path, version)));

export const deckFromVersion = (path: string, version: GivenVersion): Promise<boolean> =>
  doing("Could not make a deck of the version", async (client) => {
    const { path: made, title, undo } = await newDeckFromVersion(client, path, version);
    say(`Made “${title}”`, closing(made, undo), show(made));
  });
