// What the editor says to the assistant for each help it offers. A request names the slide and the elements it is about, so it needs
// nothing the assistant cannot read from it; it tells the assistant to change the deck only through its tools (so its work is marked,
// can wait for review, and is undone with one step) and to say what it changed.

import type { AiTask } from "./ai-host.ts";

/** Where in the deck a request is about. */
export interface AiScope {
  slideNumber: number;
  slideId: string;
  slideTitle: string;
  /** The elements selected on the slide, by id. */
  elementIds: readonly string[];
  /** The words selected in a text box being edited, when there are some. */
  words?: string;
  /** The page a deck is built from. */
  page?: { path: string; title: string };
}

/** The tasks that work on words, and so need some selected. */
export const WORD_TASKS: readonly AiTask[] = ["rewrite", "shorten", "bullets", "grammar"];

/** The tasks that change how slides look and not what they say: the editor keeps the deck as it was and shows before and after. */
export const DESIGN_TASKS: readonly AiTask[] = ["design-slide", "design-deck"];

/** What each task is called in a menu. */
export const TASK_LABELS: Readonly<Record<AiTask, string>> = {
  rewrite: "Rewrite",
  shorten: "Shorten",
  bullets: "Make bullets",
  grammar: "Fix grammar",
  "design-slide": "Improve the design of this slide",
  "design-deck": "Improve the design of this deck",
  layout: "Suggest a layout",
  notes: "Write speaker notes",
  build: "Build from a note…",
  check: "Check the deck",
};

const where = (scope: AiScope): string => `slide ${scope.slideNumber} (“${scope.slideTitle}”, id ${scope.slideId})`;

/** What a word task works on: the words selected, else the selected elements, else the whole slide. */
function target(scope: AiScope): string {
  if (scope.words?.trim()) return `these words on ${where(scope)}: “${scope.words.trim()}”`;
  if (scope.elementIds.length > 0) return `the text of the selected element${scope.elementIds.length === 1 ? "" : "s"} (${scope.elementIds.join(", ")}) on ${where(scope)}`;
  return `the text on ${where(scope)}`;
}

const SAFELY = "Change the deck only with your deck tools, so I can see and undo it. Keep the rest as it is.";

/** How the slides look, for every task that lays them out. */
const LOOK = "One theme, few colours, no decoration.";

/** What makes slides worth showing, for the task that writes them. */
const GOOD = `One idea a slide, few words, titles that say the message, real pictures and simple drawings before text, the talk in the notes. ${LOOK}`;

/** A person's own way of making slides goes before this one. */
const SKILL = "If a skill for slides is on, follow it first and say so in one short sentence.";

/** How to improve a design. The words are the person's: the editor compares them afterwards. */
const DESIGN = `Every word and number, in the notes too, stays exactly as it is. Use layouts (apply_layout), designs (rearrange_slide, or add_part with the words that are there), charts of numbers that are there (set_chart_data) and simple diagrams (add_diagram). ${LOOK} ${SKILL}`;

/** The request for a task. */
export function promptFor(task: AiTask, scope: AiScope): string {
  switch (task) {
    case "rewrite":
      return `Rewrite ${target(scope)} so it reads better, keeping its meaning, its tone and about the same length. Change the words only: keep the formatting and the layout. ${SAFELY}`;
    case "shorten":
      return `Shorten ${target(scope)} by about a third, keeping the key points and dropping filler. Change the words only. ${SAFELY}`;
    case "bullets":
      return `Turn ${target(scope)} into short bullet points, one idea each, no more than about eight words a line. ${SAFELY}`;
    case "grammar":
      return `Fix the spelling, grammar and punctuation in ${target(scope)}. Change nothing else: not the wording, the style or the layout. ${SAFELY}`;
    case "design-deck":
      return `Improve the design of this deck. Look at all slides drawn (render_grid) and read what lint_deck says. Leave good slides alone, and all slides in their order. ${DESIGN} Look at each slide you changed again and mend it, then say in one line each what you did. ${SAFELY}`;
    case "design-slide":
      return `Improve the design of ${where(scope)}. Look at it drawn (render_slide), and at its neighbours, and read what lint_deck says of it. If it is good, leave it and say so. ${DESIGN} Look at it again when you are done. ${SAFELY}`;
    case "layout":
      return `Suggest a better layout for ${where(scope)}: look at it as drawn, say in two sentences what you would change and why, then do it with a layout of the theme or rearrange_slide, and run lint_deck. Keep the words. ${LOOK} ${SAFELY}`;
    case "notes":
      return `Write speaker notes for ${where(scope)} with set_notes: 60 to 120 words, in the first person, what I would say aloud and not what the slide says. Keep what my notes hold already. ${SAFELY}`;
    case "build": {
      const page = scope.page ? `the note “${scope.page.title}” (${scope.page.path})` : "the note I choose";
      return `Build slides from ${page}. First show me an outline (a title, one line a slide) and wait for my reply. Then build the slides here with add_slide and designs (add_part), or with build_deck if I want a new deck. Look at every slide drawn, mend it, and run lint_deck. ${GOOD} ${SKILL} ${SAFELY}`;
    }
    case "check":
      return `Check this whole deck. Fix what lint_deck reports, then look at each slide as it is drawn and fix what looks wrong: overlapping or cut-off text, empty slots, pictures without alternative text, layouts that differ for no reason. Keep my words. Then list in short what you changed and what is left for me to decide. ${SAFELY}`;
  }
}
