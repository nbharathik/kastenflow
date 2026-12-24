// Keeps the notes on this device the same as the branch on GitHub: asks what
// is there, fetches what is new, a little at a time, and says plainly when it
// has to wait. It only ever reads.

import type { NoteInfo } from "../core/note";
import type { Opened } from "../engine/library";
import type { Engine } from "../engine/protocol";
import type { Entry, GitHub, Repo, TreeAnswer } from "../github/client";
import { GitHubError, troubleOf, type Trouble } from "../github/errors";

export interface SyncState {
  phase: "idle" | "checking" | "reading" | "waiting";
  /** Of what was new, how much is here. */
  done: number;
  total: number;
  /** While waiting: the moment it goes on. */
  until: number;
  /** What stopped it last, until it next works. */
  trouble: Trouble | null;
  /** When the branch was last seen to be the same as here; 0 for never. */
  checked: number;
}

export interface Hooks {
  notes(changed: NoteInfo[], removed: string[]): void;
  files(files: Entry[]): void;
  state(state: SyncState): void;
}

interface Options {
  engine: Engine;
  github: () => GitHub;
  repo: Repo;
  branch: string;
  hooks: Hooks;
  now?: () => number;
  pause?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** Requests at a time. */
const PARALLEL = 5;
/** Files asked for in one request, and how much text that may be. */
const MANY = 60;
const MUCH = 700_000;
/** Requests left alone for opening notes and sending captures. */
const RESERVE = 150;
/** GitHub asks to stay under 900 requests a minute. */
const PACE = 80;
/** Texts gathered before the notes on screen are renewed. */
const BATCH = 60;
/** Notes after which the search index is saved on the way, in case the page is closed before all are here. */
const SAVE = 2000;

export class Reader {
  private wanted = new Map<string, Entry>();
  private etag = "";
  private running: Promise<void> | null = null;
  private readonly stopped = new AbortController();
  private state: SyncState = { phase: "idle", done: 0, total: 0, until: 0, trouble: null, checked: 0 };
  private bulk = true;
  private lastAsked = 0;
  private unsaved = 0;
  /** Ends the wait of each lane that waits. */
  private readonly waiting = new Set<() => void>();

  constructor(private readonly options: Options) {}

  /** Starts from what is on the device. */
  start(opened: Opened, checked: number): void {
    this.etag = opened.etag;
    this.wanted = new Map(opened.wanted.map((entry) => [entry.path, entry]));
    this.say({ checked });
  }

  stop(): void {
    this.stopped.abort();
  }

  /**
   * Looks for what is new and fetches it. While it runs, a second call only
   * ends a wait: at once when a person asks, else no sooner than GitHub said.
   */
  refresh(asked = true): Promise<void> {
    if (asked || this.state.until <= this.now()) this.wake();
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  /** What is kept may say more than the branch holds: the next look reads the whole list, also when nothing changed since. */
  forget(): void {
    this.etag = "";
  }

  /** Fetches one note ahead of all others. False when it is not among what is missing. */
  async fetchNow(path: string): Promise<boolean> {
    const entry = this.wanted.get(path);
    if (!entry) return false;
    const text = await this.options.github().text(this.options.repo, entry.sha);
    await this.keep([{ entry, text }]);
    return true;
  }

  private async run(): Promise<void> {
    const { engine, hooks } = this.options;
    try {
      this.say({ phase: "checking", done: 0, total: 0 });
      const answer = await this.look();
      if (!answer) return;
      if (answer.entries) {
        const { files, wanted, removed, etag } = await engine.setTree(answer.entries, answer.etag);
        this.etag = etag;
        this.wanted = new Map(wanted.map((entry) => [entry.path, entry]));
        hooks.files(files);
        if (removed.length > 0) hooks.notes([], removed);
      }
      this.say({ trouble: null });
      if (this.wanted.size > 0) {
        this.say({ phase: "reading", total: this.wanted.size });
        await this.fetchAll();
        if (this.stopped.signal.aborted) return;
        this.unsaved = 0;
        await engine.settle();
      }
      this.say({ phase: "idle", checked: this.now(), trouble: null });
    } catch (error) {
      if (this.stopped.signal.aborted) return;
      this.say({ phase: "idle", until: 0, trouble: troubleOf(error) });
      throw error;
    }
  }

  /** The list of files, after however long GitHub asks to wait for it. Null when this reader was stopped meanwhile. */
  private async look(): Promise<TreeAnswer | null> {
    const { repo, branch } = this.options;
    for (;;) {
      try {
        const answer = await this.options.github().tree(repo, branch, this.etag);
        return this.stopped.signal.aborted ? null : answer;
      } catch (error) {
        if (this.stopped.signal.aborted) return null;
        if (troubleOf(error) !== "wait") throw error;
        await this.waitUntil((error as GitHubError).until, "checking");
      }
    }
  }

  /** Fetches everything wanted. A wait for GitHub's limit is part of it. */
  private async fetchAll(): Promise<void> {
    let arrived: { entry: Entry; text: string }[] = [];
    let stop: Error | null = null;
    const taken = new Set<string>();
    const deliver = async (some: { entry: Entry; text: string }[], all = false) => {
      arrived.push(...some);
      if (arrived.length === 0 || (!all && arrived.length < BATCH && this.wanted.size > arrived.length)) return;
      const batch = arrived;
      arrived = [];
      await this.keep(batch);
    };
    const next = (): Entry[] => {
      const out: Entry[] = [];
      let size = 0;
      for (const entry of this.wanted.values()) {
        if (taken.has(entry.path)) continue;
        if (out.length > 0 && size + entry.size > MUCH) break;
        out.push(entry);
        size += entry.size;
        if (!this.bulk || out.length >= MANY) break;
      }
      out.forEach((entry) => taken.add(entry.path));
      return out;
    };
    const lane = async () => {
      for (let entries = next(); entries.length > 0 && !stop && !this.stopped.signal.aborted; entries = next()) {
        for (let faults = 0; !stop && !this.stopped.signal.aborted; ) {
          try {
            await deliver(await this.fetchSome(entries));
            break;
          } catch (error) {
            const trouble = troubleOf(error);
            if (trouble === "wait") await this.waitUntil((error as GitHubError).until);
            else if (trouble === "server" && ++faults < 3) await this.pause(1000 * faults);
            // The file went while this ran; the next look at the branch knows.
            else if (trouble === "missing" && entries.length === 1) break;
            else stop = error instanceof Error ? error : new GitHubError("odd");
          }
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, lane));
    await deliver([], true);
    if (stop) throw stop as Error;
  }

  /** The texts of a few files: in one request where GitHub will, else one by one. */
  private async fetchSome(entries: Entry[]): Promise<{ entry: Entry; text: string }[]> {
    const { repo } = this.options;
    const out: { entry: Entry; text: string }[] = [];
    let left = entries;
    if (this.bulk && entries.length > 1) {
      try {
        const texts = await this.options.github().texts(repo, entries.map((entry) => entry.sha));
        left = [];
        for (const entry of entries) {
          const text = texts.get(entry.sha);
          if (text === undefined) left.push(entry);
          else out.push({ entry, text });
        }
      } catch (error) {
        // It may be closed to this token. One by one always works, only slower.
        if (!["forbidden", "odd", "missing"].includes(troubleOf(error))) throw error;
        this.bulk = false;
      }
    }
    for (const entry of left) {
      const { allowance } = this.options.github();
      if (allowance.left < RESERVE && allowance.resets > this.now()) await this.waitUntil(allowance.resets);
      await this.inTurn();
      if (this.stopped.signal.aborted) return out;
      try {
        out.push({ entry, text: await this.options.github().text(repo, entry.sha) });
      } catch (error) {
        if (troubleOf(error) === "missing" && entries.length > 1) continue;
        if (out.length > 0) await this.keep(out);
        throw error;
      }
    }
    return out;
  }

  private async keep(items: { entry: Entry; text: string }[]): Promise<void> {
    if (this.stopped.signal.aborted) return;
    const fresh = items.filter(({ entry }) => this.wanted.get(entry.path)?.sha === entry.sha);
    if (fresh.length === 0) return;
    const infos = await this.options.engine.add(fresh.map(({ entry, text }) => ({ path: entry.path, sha: entry.sha, text })));
    if (this.stopped.signal.aborted) return;
    for (const { entry } of fresh) this.wanted.delete(entry.path);
    this.say({ done: Math.max(0, this.state.total - this.wanted.size) });
    if (infos.length > 0) this.options.hooks.notes(infos, []);
    if ((this.unsaved += infos.length) < SAVE) return;
    this.unsaved = 0;
    await this.options.engine.settle();
  }

  /** Holds every lane until `until`, or until the person asks again. */
  private async waitUntil(until: number, then: "checking" | "reading" = "reading"): Promise<void> {
    const ms = Math.max(1000, until - this.now());
    this.say({ phase: "waiting", until: this.now() + ms, trouble: "wait" });
    const woken = new Promise<void>((resolve) => this.waiting.add(resolve));
    // One lane that may go on wakes the others too.
    await Promise.race([this.pause(ms), woken]);
    this.wake();
    if (!this.stopped.signal.aborted) this.say({ phase: then, until: 0, trouble: null });
  }

  private wake(): void {
    const waiting = [...this.waiting];
    this.waiting.clear();
    waiting.forEach((go) => go());
  }

  /** Spaces single requests out. */
  private async inTurn(): Promise<void> {
    const at = Math.max(this.now(), this.lastAsked + PACE);
    this.lastAsked = at;
    if (at > this.now()) await this.pause(at - this.now());
  }

  private pause(ms: number): Promise<void> {
    return (this.options.pause ?? pause)(ms, this.stopped.signal);
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private say(change: Partial<SyncState>): void {
    if (this.stopped.signal.aborted) return;
    this.state = { ...this.state, ...change };
    this.options.hooks.state(this.state);
  }
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, Math.min(ms, 2 ** 31 - 1));
    signal.addEventListener("abort", done, { once: true });
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
  });
