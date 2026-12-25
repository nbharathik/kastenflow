// Making a deck from a template and opening it: what every way to start one on the Slides home comes to.

import { DeckEngine, UNTITLED, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";
import { type OpenHow, useWorkspace } from "../workspace/store";
import { startFromBrand } from "./brand-host";
import { useDecks } from "./store";
import { deckFromTemplate } from "./templates";

export interface NewDeckOptions {
  title?: string;
  project?: string | null;
  /** A built-in template's name. */
  template: string;
  size?: { w: number; h: number };
  /** The template's example slides; a blank presentation has none. */
  examples: boolean;
}

/** Takes the name of a deck nobody named off its first slide: the empty title says what to do there, and the name follows what is written. */
function leaveTitleEmpty(engine: DeckEngine): void {
  const slide = engine.deck.slides[0];
  const title = slide?.elements.find((element) => element.type === "text" && element.placeholder === "title");
  if (!slide || title?.type !== "text") return;
  const words = title.text.paragraphs.flatMap((paragraph) => paragraph.runs.map((run) => run.t)).join("");
  if (words === UNTITLED) engine.apply("set_rich_text", { slide: slide.id, id: title.id, text: { ...title.text, paragraphs: [{ runs: [] }] } });
}

/** Makes the deck in the vault and answers its path. The list of decks is read again. */
export async function makeDeck(client: VaultClient, { title = UNTITLED, project = null, template, size = { w: 960, h: 540 }, examples }: NewDeckOptions): Promise<string> {
  await loadSlides();
  const engine = DeckEngine.create(title, template, undefined, { size, examples });
  // A new deck starts from the brand kit of its project, or of the vault, when there is one.
  await startFromBrand(client, project, engine);
  if (title === UNTITLED) leaveTitleEmpty(engine);
  const text = engine.save();
  engine.dispose();
  const path = await client.createDeck(title, project, text);
  await useDecks.getState().load();
  return path;
}

/** What the New deck window was told. */
export interface ChosenDeck {
  /** Empty: the deck takes its name from its first title. */
  title: string;
  project: string | null;
  /** A built-in design's name, or the path of a template of the person's own, which brings its own shape. */
  from: { design: string; size: { w: number; h: number } } | { template: string };
  examples: boolean;
}

/** Makes the deck as it was chosen, look and all, and answers its path. The list of decks is read again. */
export async function makeChosen(client: VaultClient, { title, project, from, examples }: ChosenDeck): Promise<string> {
  await loadSlides();
  const name = title.trim() || UNTITLED;
  const engine = "design" in from ? DeckEngine.create(name, from.design, undefined, { size: from.size, examples }) : DeckEngine.open(await deckFromTemplate(client, from.template, name, examples));
  let text: string;
  try {
    // A built-in design takes the brand's colours, fonts and logo; a template of the person's own has its look already.
    if ("design" in from) await startFromBrand(client, project, engine);
    if (name === UNTITLED) leaveTitleEmpty(engine);
    text = engine.save();
  } finally {
    engine.dispose();
  }
  const path = await client.createDeck(name, project, text);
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
