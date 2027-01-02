// "Balanced" for a thread: when its turn ends with changes staged, the small
// ones to the page or the deck being worked on are applied (the same call as
// the Apply button, so the same core write, commit and undo); anything larger
// or riskier stays staged as a card for the person to decide. Ask first for all
// agents and a locked note win over this, as over every choice.

import { countChanges, diffLines } from "../../review/diff";
import { useChat } from "../store";
import type { Thread } from "../thread";
import type { ChangesView } from "../types";
import { heldByMode, writeChoiceOf } from "../writes";
import { applyChanges, loadChanges } from "./changes";

/** Most lines a change may add and remove together, and remove alone, to count as small. */
export const SMALL_CHANGE = 40;
export const SMALL_REMOVAL = 20;
/** The same for a deck, whose file takes several lines for each thing on a slide. */
export const SMALL_DECK_CHANGE = 90;
export const SMALL_DECK_REMOVAL = 40;

/** A step that moves, renames or takes something out of the vault is never small. */
const RISKY_STEP = /\b(trash|delete|remove|move|rename|restore)\b/i;

/** What the person is working on in this thread: its page chips, the pages its selections come from, and the deck whose slide is in front. */
export function workingPaths(thread: Pick<Thread, "context">): Set<string> {
  const paths = new Set<string>();
  for (const chip of thread.context) {
    if ((chip.kind === "note" || chip.kind === "slide") && chip.ref[0]) paths.add(chip.ref[0]);
    if (chip.kind === "selection" && chip.selection?.source.kind === "page") paths.add(chip.selection.source.path);
  }
  return paths;
}

/** How many slides a deck's text has; null when it cannot be read. */
function slidesIn(text: string): number | null {
  try {
    const { slides } = JSON.parse(text) as { slides?: unknown };
    return Array.isArray(slides) ? slides.length : null;
  } catch {
    return null;
  }
}

/** Whether `after` has every slide of `before`, by number. */
function keepsSlides(before: string, after: string): boolean {
  const [had, has] = [slidesIn(before), slidesIn(after)];
  return had !== null && has !== null && has >= had;
}

/** Whether a staged set is small and safe to apply without asking: edits to notes and decks in `scope` that exist, add
 * nothing else (no new files or pictures), moved nothing, and are short. */
export function isSmallAndSafe(view: ChangesView, scope: ReadonlySet<string>): boolean {
  if (view.files.length === 0 || view.pictures.length > 0) return false;
  if (view.steps.some((step) => RISKY_STEP.test(step.summary) || step.paths.some((p) => !scope.has(p)))) return false;
  return view.files.every((file) => {
    const deck = file.kind === "deck";
    if ((file.kind !== "note" && !deck) || file.new || file.stale || file.before === null || !scope.has(file.path)) return false;
    if (file.after.trim() === "" && file.before.trim() !== "") return false;
    if (deck && !keepsSlides(file.before, file.after)) return false;
    const { added, removed } = countChanges(diffLines(file.before, file.after));
    return added + removed <= (deck ? SMALL_DECK_CHANGE : SMALL_CHANGE) && removed <= (deck ? SMALL_DECK_REMOVAL : SMALL_REMOVAL);
  });
}

/** Applies the thread's staged changes if it is on Balanced and they are small and safe; whether it did. */
export async function autoApplyIfSmall(chat: string): Promise<boolean> {
  const thread = useChat.getState().threads[chat];
  if (!thread || thread.streaming || !thread.changes || writeChoiceOf(thread) !== "auto") return false;
  // Ask first for all agents holds every change; the choice cannot loosen it.
  if (heldByMode() === "review") return false;
  let view: ChangesView;
  try {
    view = await loadChanges(chat);
  } catch {
    return false;
  }
  if (!isSmallAndSafe(view, workingPaths(thread))) return false;
  const done = await applyChanges(chat);
  return done.ok && done.value.status === "applied";
}
