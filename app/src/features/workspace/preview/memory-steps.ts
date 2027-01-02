// The browser preview keeps no commits. What moves pages keeps the texts it
// changed instead, so that one Undo gives back every byte and every place, as
// taking back a commit does in the core.

import type { Placed, Undone } from "../../../lib/vault/types";
import { relinkBoards } from "./board-extras";
import { MemoryNotes } from "./memory-notes";
import { newId } from "./vault-text";

interface Step {
  commit: string;
  moves: [string, string][];
  /** The texts it changed or moved away, by the path they had. */
  was: Map<string, string>;
  /** The texts it left in their place. */
  left: Map<string, string>;
}

/** How many of the last steps can be taken back. */
const KEPT = 20;

const unlike = (a: Map<string, string>, b: Map<string, string>) => new Map([...a].filter(([path, text]) => b.get(path) !== text));

export class MemorySteps extends MemoryNotes {
  private steps: Step[] = [];

  private texts(): Map<string, string> {
    return new Map(Object.entries(this.data.files).map(([path, file]) => [path, file.text]));
  }

  /** Runs `change` as one step, and names it for `stepBack`, as the core names its commit. */
  protected async step(change: () => Promise<Placed>): Promise<Placed> {
    const before = this.texts();
    const done = await change();
    const after = this.texts();
    const step = { commit: newId(this.now()), moves: done.moves, was: unlike(before, after), left: unlike(after, before) };
    if (step.was.size + step.left.size === 0) return { ...done, commit: null };
    this.steps = [...this.steps, step].slice(-KEPT);
    return { ...done, commit: step.commit };
  }

  /** Takes the step `commit` back while every page is as that left it. Null when it is no step. */
  protected stepBack(commit: string): Undone | null {
    const step = this.steps.find((s) => s.commit === commit);
    if (!step) return null;
    const { files } = this.data;
    const changed = [...step.left].find(([path, text]) => files[path]?.text !== text)?.[0] ?? [...step.was.keys()].find((path) => files[path] && !step.left.has(path));
    if (changed) return { reverted: [], conflict: { commit, summary: "", path: changed, detail: "It was edited after this change" } };
    const back = step.moves.map(([from, to]): [string, string] => [to, from]);
    for (const [at, was] of back) {
      files[was] = files[at]!;
      delete files[at];
      this.carry(at, was);
    }
    for (const [path, text] of step.was) files[path] = { ...files[path]!, text };
    relinkBoards(this.data.boards, back);
    this.persist();
    return { reverted: [commit], conflict: null };
  }
}
