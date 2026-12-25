// Making a deck from a template and opening it: what every way to start one on the Slides home comes to.

import { DeckEngine, UNTITLED, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";
import { type OpenHow, useWorkspace } from "../workspace/store";
import { startFromBrand } from "./brand-host";
import { noteDesign } from "./start-kept";
import { useDecks } from "./store";
import { deckFromTemplate } from "./templates";

export interface NewDeckOptions {
  title?: string;
  project?: string | null;
  /** A built-in template's name, or `mine:` and the path of one of the person's own. */
  template: string;
  size?: { w: number; h: number };
  /** The template's example slides; a blank presentation has none. */
  examples: boolean;
  /** What the talk is for: its empty slides, with a hint in each slot, in place of the examples. */
  purpose?: string;
  /** Off for a design the person picked over the look of the project. */
  projectLook?: boolean;
}

/** The `template` of a deck made from one of the person's own is this and its path. */
export const MINE = "mine:";

/** Takes the name of a deck nobody named off its first slide: the empty title says what to do there, and the name follows what is written. */
export function leaveTitleEmpty(engine: DeckEngine): void {
  const slide = engine.deck.slides[0];
  const title = slide?.elements.find((element) => element.type === "text" && element.placeholder === "title");
  if (!slide || title?.type !== "text") return;
  const words = title.text.paragraphs.flatMap((paragraph) => paragraph.runs.map((run) => run.t)).join("");
  if (words === UNTITLED) engine.apply("set_rich_text", { slide: slide.id, id: title.id, text: { ...title.text, paragraphs: [{ runs: [] }] } });
}

/** Makes the deck in the vault and answers its path. The list of decks is read again. */
export async function makeDeck(client: VaultClient, { title = UNTITLED, project = null, template, size = { w: 960, h: 540 }, examples, purpose, projectLook = true }: NewDeckOptions): Promise<string> {
  await loadSlides();
  const own = template.startsWith(MINE);
  const engine = own
    ? DeckEngine.open(await deckFromTemplate(client, template.slice(MINE.length), title, examples, purpose))
    : DeckEngine.create(title, template, undefined, { size, examples, ...(purpose ? { purpose } : {}) });
  // A new deck starts from the brand kit of its project, or of the vault, when there is one. A template of the person's own has the look they gave it.
  if (!own) await startFromBrand(client, project, engine, projectLook);
  if (title === UNTITLED) leaveTitleEmpty(engine);
  const text = engine.save();
  engine.dispose();
  const path = await client.createDeck(title, project, text);
  noteDesign(template);
  await useDecks.getState().load();
  return path;
}

/** Makes a deck and opens it here (or as `how` asks); a failure is told to the person, and nothing opens. */
export async function startDeck(options: NewDeckOptions, how: OpenHow = "here"): Promise<string | null> {
  const { client, openPath, toast } = useWorkspace.getState();
  if (!client) return null;
  try {
    const path = await makeDeck(client, options);
    openPath(path, how);
    return path;
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error), "failed");
    return null;
  }
}
