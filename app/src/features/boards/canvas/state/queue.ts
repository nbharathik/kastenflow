// Saving a board: each gesture is one batch, sent to the core one after
// another in the order they were made. The board shows every batch at once
// (the last board the core returned, with the batches still on their way
// applied on top), and the core's answer then takes its place. A refused
// batch drops the ones queued after it, which were made on top of it, and
// the board is read again from disk.

import type { BoardApplied, BoardChange, RawItems, VaultClient } from "../../../../lib/vault/types";
import { applyChanges, type BoardDoc } from "../model/apply";
import { reconcile } from "../model/reconcile";

export interface Applied {
  /** What was sent. */
  changes: BoardChange[];
  /** What each change that makes something made, in order. */
  made: string[];
  /** What it took off the board, as the file had it. */
  taken?: RawItems;
  /** What it turned into something else, as it was. */
  turned?: BoardApplied["turned"];
  /** The board right before this batch and right after it. */
  before: BoardDoc;
  after: BoardDoc;
}

/** What a batch comes to on the board as it is when its turn comes. */
export type Settle = (now: BoardDoc) => BoardChange[];

/** Whether a change takes something off the board or writes over words. */
const replaces = ({ kind }: BoardChange) => kind === "remove" || kind === "unlink" || kind === "text" || kind === "edge" || kind === "note" || kind === "unnote";

/** A batch that was queued behind one the core refused. */
export class Dropped extends Error {
  constructor() {
    super("An earlier change to this board was refused, so this one was not sent");
  }
}

type Client = Pick<VaultClient, "board" | "boardApply">;

export class BoardQueue {
  private server: BoardDoc;
  private pending: BoardChange[][] = [];
  private chain: Promise<unknown> = Promise.resolve();
  /** Counts refusals; batches from before one are dropped. */
  private round = 0;
  /** Counts batches sent, so a read that started before one is not taken. */
  private sent = 0;
  /** How many wait for the board to have its other path. */
  private held = 0;
  /** The board as shown: the core's last answer and the batches on their way. */
  doc: BoardDoc;

  constructor(
    private readonly client: Client,
    public path: string,
    initial: BoardDoc,
    private readonly shown: (doc: BoardDoc) => void,
    /** What is shown over the core's board although it did not take it: words that wait to be sent again. */
    private readonly over: (doc: BoardDoc) => BoardDoc = (doc) => doc,
  ) {
    this.server = initial;
    this.doc = initial;
  }

  /** Whether batches are waiting or on their way. */
  get busy(): boolean {
    return this.pending.length > 0;
  }

  /** How many batches were refused so far. */
  get refused(): number {
    return this.round;
  }

  /** Sends `changes` after every batch before it; the board shows them at once. With `settle` (an undo), what is sent is decided when
   * its turn comes, on the board as the file has it then. */
  send(changes: BoardChange[], settle?: Settle): Promise<Applied> {
    const round = this.round;
    this.sent++;
    this.pending.push(changes);
    this.show();
    const run = this.chain.then(async () => {
      if (round !== this.round) throw new Dropped();
      try {
        // Somebody may have changed the board a moment ago. What they did is what an undo must leave alone, and what undoing this batch
        // must bring back. When it cannot be read, the board as last seen is used.
        if (settle || changes.some(replaces)) await this.reload().catch(() => {});
        const before = this.server;
        const now = settle ? settle(before) : changes;
        this.pending[0] = now;
        const result: BoardApplied = now.length > 0 ? await this.client.boardApply(this.path, now) : { made: [], board: before };
        this.pending.shift();
        this.server = reconcile(this.server, result.board);
        this.show();
        return { changes: now, made: result.made, taken: result.taken, turned: result.turned, before, after: this.server };
      } catch (err) {
        this.round++;
        this.pending = [];
        // The failure below is what the caller says; a reload that fails too keeps the board as it is.
        await this.reload().catch(() => {});
        throw err;
      }
    });
    // The chain only keeps order; each batch's own failure is reported through `run`.
    this.chain = run.catch(() => {});
    return run;
  }

  /** Lets nothing go out until the returned call: the file is getting another path, and what is done meanwhile is for that one. */
  hold(): () => void {
    let go = () => {};
    const until = new Promise<void>((done) => (go = done));
    this.chain = this.chain.then(() => until);
    this.held++;
    return () => {
      this.held--;
      go();
    };
  }

  /** Resolves once every batch sent so far is done. */
  idle(): Promise<void> {
    return this.chain.then(() => {});
  }

  /** Reads the board again when nothing is on its way, and takes it only
   * if it differs (an agent may have added cards). Our own writes come
   * back here too, and change nothing. A read that a batch overtook may
   * miss that batch, so it is dropped; the batch's own change brings the
   * next read. */
  async refresh(): Promise<boolean> {
    if (this.busy || this.held > 0) return false;
    const sent = this.sent;
    const fresh = await this.client.board(this.path);
    if (this.busy || sent !== this.sent) return false;
    const next = reconcile(this.server, fresh);
    if (next === this.server) return false;
    this.server = next;
    this.show();
    return true;
  }

  /** Takes the board from disk as it is, whatever is shown. */
  async reload(): Promise<void> {
    try {
      this.server = reconcile(this.server, await this.client.board(this.path));
    } finally {
      this.show();
    }
  }

  /** Shows the core's board with the batches on their way on top, keeping
   * the shown objects of what did not change. */
  show(): void {
    const next = reconcile(
      this.doc,
      this.pending.reduce((doc, changes) => applyChanges(doc, changes), this.over(this.server)),
    );
    if (next === this.doc) return;
    this.doc = next;
    this.shown(next);
  }
}
