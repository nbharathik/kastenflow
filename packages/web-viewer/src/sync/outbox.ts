// Captures on their way to GitHub. Each waits on the device until GitHub has
// it, through closing the page and losing the connection, and is sent once:
// its file's name holds an id of its own, and after an answer that never came
// the branch is asked whether the file got there before it is sent again.

import type { NewCapture } from "../capture/file";
import type { GitHub, Repo } from "../github/client";
import { GitHubError, troubleOf } from "../github/errors";
import type { Store } from "../store/store";

export interface Waiting extends NewCapture {
  /** The branch it was last tried on, or "" when it never was. */
  tried: string;
}

const TABLE = "outbox";
/** Tries when the branch moved under a save. */
const CONFLICTS = 5;

interface Options {
  store: Store;
  /** Called with a capture GitHub has, before it is forgotten here. */
  sent: (capture: Waiting, sha: string) => Promise<void>;
  /** Called whenever what waits has changed. */
  changed: (waiting: Waiting[]) => void;
  pause?: (ms: number) => Promise<void>;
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

  /** Sends what waits, the oldest first. Throws what stopped it; whatever was not sent still waits. */
  async send(github: GitHub, repo: Repo, branch: string): Promise<void> {
    // A second call waits for the first and then looks again, so nothing is sent twice and nothing is left out.
    while (this.running) await this.running.catch(() => undefined);
    this.running = this.alone(() => this.sendAll(github, repo, branch));
    try {
      await this.running;
    } finally {
      this.running = null;
    }
  }

  /** Only one open tab sends at a time. */
  private alone(work: () => Promise<void>): Promise<void> {
    const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
    return locks ? (locks.request("kasten-viewer-send", work) as Promise<void>) : work();
  }

  private async sendAll(github: GitHub, repo: Repo, branch: string): Promise<void> {
    for (const capture of await this.waiting()) {
      const sha = await this.sendOne(github, repo, branch, capture);
      await this.options.sent(capture, sha);
      await this.options.store.write([{ table: TABLE, key: capture.id, value: undefined }]);
      this.options.changed(await this.waiting());
    }
  }

  private async sendOne(github: GitHub, repo: Repo, branch: string, capture: Waiting): Promise<string> {
    if (capture.tried && (await github.wasSent(repo, capture.tried, capture.path))) return "";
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
