// Taking back what was done to several things at once: each by itself, so that
// one that cannot go back does not hold up the others. What is said counts them
// in plain words, and those that failed can be tried again.

import { type Say, type UndoAction } from "./undo";
import { NoLongerFits } from "./take-back";

interface Many<T> {
  /** What a person calls one of them. */
  name(item: T): string;
  /** Runs once, before the first of them. */
  first?(): unknown;
  /** Takes one back. False when somebody else changed it since; an error when it did not work. */
  back(item: T): Promise<boolean>;
  /** What became of those taken back: "restored". */
  did: string;
  /** What became of one that somebody else changed: "was already back". */
  gone: string;
  /** Runs once, after the last of them. */
  then?(): unknown;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The first few by name, then how many more. */
function named(names: readonly string[]): string {
  const shown = names.slice(0, 2).map((name) => `“${name}”`);
  return names.length > 2 ? `${shown.join(", ")} and ${names.length - 2} more` : shown.join(" and ");
}

/** Runs something that says why it did not work, and makes an error of that. */
export async function insist(run: (say: Say) => Promise<unknown>): Promise<true> {
  const said: string[] = [];
  if (await run((text) => void said.push(text))) return true;
  throw new Error(said.at(-1) ?? "It did not work");
}

/** The undo of a change to all of `items`. */
export function undoMany<T>(items: readonly T[], how: Many<T>): UndoAction["run"] {
  // Those still to do: a second try goes on with the ones that failed.
  let left = items;
  let gone: string[] = [];
  return async (say) => {
    const failed: T[] = [];
    let why = "";
    await how.first?.();
    for (const item of left) {
      try {
        if (!(await how.back(item))) gone = [...gone, how.name(item)];
      } catch (err) {
        if (err instanceof NoLongerFits) gone = [...gone, how.name(item)];
        else {
          failed.push(item);
          why ||= message(err);
        }
      }
    }
    left = failed;
    await how.then?.();
    if (failed.length === 0 && gone.length === 0) return true;
    const done = items.length - failed.length - gone.length;
    const others = gone.length > 0 ? `${named(gone)} ${gone.length > 1 ? how.gone.replace(/^was /, "were ") : how.gone}` : "";
    if (failed.length > 0) throw new Error([`${done} of ${items.length} ${how.did}`, others, `${named(failed.map(how.name))} could not be: ${why}`].filter(Boolean).join("; "));
    if (done === 0) throw new NoLongerFits(`Nothing to undo: ${others}`);
    say(`${done} of ${items.length} ${how.did}; ${others}`);
    return true;
  };
}
