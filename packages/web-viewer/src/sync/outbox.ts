// Captures on their way to GitHub. Each waits on the device until GitHub has
// it, through closing the page and losing the connection, and is sent once:
// its file's name holds an id of its own, and after an answer that never came
// the branch is asked whether the file got there before it is sent again.

import type { NewCapture } from "../capture/file";
import type { GitHub, Repo } from "../github/client";
import { GitHubError, troubleOf, type Trouble } from "../github/errors";
import type { Store } from "../store/store";

export interface Waiting extends NewCapture {
  /** The branch it was last tried on, or "" when it never was. */
  tried: string;
  /** Why GitHub did not take this one, while it takes others. */
  stuck?: Trouble;
}

const TABLE = "outbox";
/** Tries when the branch moved under a save. */
const CONFLICTS = 5;
/** How long a tab waits for another one that is sending. */
const TURN_MS = 20_000;
/** What may be wrong with one file alone. Anything else stops them all: no connection, the token, a limit, the branch. */
const OWN: ReadonlySet<Trouble> = new Set<Trouble>(["refused", "conflict", "odd"]);

interface Options {
  store: Store;
  /** Called with a capture GitHub has, before it is forgotten here; `sha` is "" for one it already had. */
  sent: (capture: Waiting, sha: string) => Promise<void>;
  /** Called whenever what waits has changed. */
  changed: (waiting: Waiting[]) => void;
  pause?: (ms: number) => Promise<void>;
  /** The browser's locks, which all open tabs share. */
  locks?: Pick<LockManager, "request">;
  /** How long to wait for another tab's turn to end. */
  turn?: number;
}

export class Outbox {
  private running: Promise<void> | null = null;

  constructor(private readonly options: Options) {}

  async waiting(): Promise<Waiting[]> {
    return (await this.options.store.all<Waiting>(TABLE)).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  }

  /** Keeps a capture. Once this has come back, it is safe on the device. */
  async keep(capture: NewCapture): Promise<void> {
    await this.options.store.write([{ table: TABLE, key: capture.id, value: { ...capture, tried: "" } satisfies Waiting }]);
    this.options.changed(await this.waiting());
  }

  /** Forgets a capture GitHub does not take. Never one that is just being sent, or that got there after all. */
  async drop(id: string): Promise<void> {
    await this.inTurn(async () => {
      const capture = await this.options.store.get<Waiting>(TABLE, id);
      if (capture?.stuck) await this.options.store.write([{ table: TABLE, key: id, value: undefined }]);
    });
    this.options.changed(await this.waiting());
  }

  /**
   * Sends what waits, the oldest first, and what GitHub did not take before
   * last. Throws what stopped it; whatever was not sent still waits.
   */
  send(github: GitHub, repo: Repo, branch: string): Promise<void> {
    return this.inTurn(() => this.sendAll(github, repo, branch));
  }

  /** A second call waits for the first and then looks again, so nothing is sent twice and nothing is left out. */
  private async inTurn(work: () => Promise<void>): Promise<void> {
    while (this.running) await this.running.catch(() => undefined);
    this.running = this.alone(work);
    try {
      await this.running;
    } finally {
      this.running = null;
    }
  }

  /**
   * Only one open tab sends at a time. A phone may put a tab to sleep in the
   * middle of it: after a while this one goes on without waiting. Nothing is
   * sent twice for that, as a file that is there already is not added again.
   */
  private async alone(work: () => Promise<void>): Promise<void> {
    const locks = this.options.locks ?? (typeof navigator === "undefined" ? undefined : navigator.locks);
    if (!locks) return work();
    const signal = AbortSignal.timeout(this.options.turn ?? TURN_MS);
    let mine = false;
    const inTurn = () => {
      mine = true;
      return work();
    };
    try {
      await locks.request("kasten-viewer-send", { signal }, inTurn);
    } catch (error) {
      if (mine || !signal.aborted) throw error;
      await work();
    }
  }

  private async sendAll(github: GitHub, repo: Repo, branch: string): Promise<void> {
    const all = await this.waiting();
    // Another tab may have sent or added some.
    this.options.changed(all);
    for (const capture of all.sort((a, b) => Number(!!a.stuck) - Number(!!b.stuck))) {
      try {
        const sha = await this.sendOne(github, repo, branch, capture);
        await this.options.sent(capture, sha);
        await this.options.store.write([{ table: TABLE, key: capture.id, value: undefined }]);
      } catch (error) {
        const stuck = troubleOf(error);
        if (!(error instanceof GitHubError) || !OWN.has(stuck)) throw error;
        // The others need not wait for it.
        const kept = (await this.options.store.get<Waiting>(TABLE, capture.id)) ?? capture;
        await this.options.store.write([{ table: TABLE, key: capture.id, value: { ...kept, stuck } satisfies Waiting }]);
      }
      this.options.changed(await this.waiting());
    }
  }

  private async sendOne(github: GitHub, repo: Repo, branch: string, capture: Waiting): Promise<string> {
    // The branch it was tried on may have become another one since, with the file on it.
    for (const tried of new Set(capture.tried ? [capture.tried, branch] : [])) if (await github.wasSent(repo, tried, capture.path)) return "";
    // Written down first: if the page is closed before the answer, the next try knows to ask.
    await this.options.store.write([{ table: TABLE, key: capture.id, value: { ...capture, tried: branch } }]);
    const message = capture.day ? "Add a journal line from the web" : "Add a note from the web";
    for (let n = 1; ; n++) {
      try {
        return await github.addFile(repo, branch, capture.path, capture.text, message);
      } catch (error) {
        const trouble = troubleOf(error);
        if (trouble === "exists") return "";
        if (trouble !== "conflict" || n >= CONFLICTS) throw error instanceof Error ? error : new GitHubError("odd");
        await (this.options.pause ?? pause)(200 * 2 ** n * (0.5 + Math.random()));
      }
    }
  }
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
