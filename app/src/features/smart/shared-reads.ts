// One answer for the same question. Several smart blocks often ask for the same
// notes (the notes of a tag, the open to-dos), and every change of the vault
// makes each of them ask again. A question asked while the same one is on its
// way, or just after it was answered, gets that answer, so one change of the
// vault costs the app each different question once.
//
// Shared are only reads whose answer is the same whichever smart page asks. An
// answer never outlives a change: it belongs to one state of the vault
// (`stampOf`), any write through here forgets all of them, and it is let go
// after a moment in any case. A Studio reads only what its manifest grants, so
// its calls do not go through here.

import { isWriteCall } from "../../lib/vault/smart-types";
import { useRevision } from "../workspace/revision";
import type { VaultCall } from "./schema";

/** How long an answer is given again. Blocks that open or wake together ask within it. */
export const SHARED_MS = 2_000;
/** The most answers held at once; past it a question is asked for itself. */
export const MAX_SHARED = 40;

/** Kinds whose answer does not depend on the page that asks. */
const SAME_FOR_ALL: readonly VaultCall["kind"][] = ["query", "list", "tasks"];

/** The state of the vault: another one after every change to a file of it. */
const vaultState = () => {
  const { revision } = useRevision.getState();
  return `${revision.epoch}:${revision.all}`;
};

export class SharedReads {
  private readonly answers = new Map<string, Promise<unknown>>();
  private state = "";

  constructor(private readonly stateNow: () => string = vaultState) {}

  /** The answer to `call`: one already there or on its way, else what `ask` gives. */
  async ask(call: VaultCall, ask: () => Promise<unknown>): Promise<unknown> {
    if (isWriteCall(call)) return this.write(ask);
    if (!SAME_FOR_ALL.includes(call.kind)) return ask();
    const state = this.stateNow();
    if (state !== this.state) {
      this.answers.clear();
      this.state = state;
    }
    const key = JSON.stringify(call);
    const there = this.answers.get(key);
    if (there) {
      // A refusal is for the page that asked first (its frame may be gone): this one asks for itself.
      return there.catch(() => ask());
    }
    const answer = ask();
    if (this.answers.size < MAX_SHARED) this.keep(key, answer);
    return answer;
  }

  /** A page reads what it has just written: what was read before the write, or while it ran, is not given again. */
  private async write(ask: () => Promise<unknown>): Promise<unknown> {
    this.answers.clear();
    try {
      return await ask();
    } finally {
      this.answers.clear();
    }
  }

  private keep(key: string, answer: Promise<unknown>): void {
    this.answers.set(key, answer);
    const forget = () => {
      if (this.answers.get(key) === answer) this.answers.delete(key);
    };
    // Counted from when the answer came: a slow question is shared as long as it is on its way.
    answer.then(() => setTimeout(forget, SHARED_MS), forget);
  }
}

/** The answers all smart pages of the window share. */
export const sharedReads = new SharedReads();
