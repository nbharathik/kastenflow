// Everything the screens show and everything a person can do, without any
// drawing: signing in and out, reading, capturing. The screens read one
// snapshot of it and are told when there is a new one.

import { makeCapture } from "../capture/file";
import { filesIn, type FileInfo } from "../core/files";
import { readNote, type NoteInfo } from "../core/note";
import { Vault } from "../core/vault";
import type { Opened } from "../engine/library";
import type { Engine } from "../engine/protocol";
import { findBranch } from "../github/branch";
import type { Entry, GitHub, Repo } from "../github/client";
import { GitHubError, troubleOf, type Trouble } from "../github/errors";
import type { Store } from "../store/store";
import { Outbox, type Waiting } from "../sync/outbox";
import { Reader, type SyncState } from "../sync/reader";
import { Pictures } from "./pictures";

export interface Account extends Repo {
  token: string;
  branch: string;
}

export interface Snapshot {
  status: "starting" | "out" | "in" | "broken";
  /** The sample notes, which never leave the page. */
  sample: boolean;
  /** Who is signed in where; the token stays inside. */
  place: (Repo & { branch: string }) | null;
  vault: Vault;
  files: ReadonlyMap<string, Entry>;
  sync: SyncState;
  /** Captures that wait to be sent, by path. */
  waiting: ReadonlyMap<string, Waiting>;
  /** What keeps them waiting. */
  sending: "" | "now" | Trouble;
}

/** What another open tab on this device has done: signed out, changed what waits to be sent, or sent one of those. */
export type News = "out" | "outbox" | { sent: string; sha: string };

/** What the session needs of the world outside: real in the page, made up in the tests and for the sample notes. */
export interface World {
  /** The token, the settings, the draft and what waits to be sent. */
  own: Store;
  /** What another app shared, taken care of here so that signing out clears it too. */
  shared?: Store;
  /** Pictures that were seen. */
  pictures: Store;
  /** `end` stops it at once, whatever it is doing. One without it is asked to forget its notes. */
  engine: () => Engine & { end?: () => void };
  /** Deletes notes that an earlier sign-out left on the device. */
  sweep?: () => Promise<void>;
  github: (token: string) => GitHub;
  /** Tells the other open tabs what happened in this one. */
  tell?: (news: News) => void;
  sample?: boolean;
  now?: () => number;
  /** How long to gather new notes before the lists are made anew. */
  gather?: number;
}

const QUIET: SyncState = { phase: "idle", done: 0, total: 0, until: 0, trouble: null, checked: 0 };
const NOTHING: Snapshot = { status: "starting", sample: false, place: null, vault: new Vault([]), files: new Map(), sync: QUIET, waiting: new Map(), sending: "" };
export const OWN_TABLES = ["state", "outbox", "drafts"] as const;

export class Session {
  private snapshot: Snapshot;
  private readonly listeners = new Set<() => void>();
  private readonly notes = new Map<string, NoteInfo>();
  private readonly drafts = new Map<string, NoteInfo>();
  private papers: FileInfo[] = [];
  private account: Account | null = null;
  private hub: GitHub | null = null;
  private engineNow: ReturnType<World["engine"]> | null = null;
  private reader: Reader | null = null;
  private outbox: Outbox;
  private opened: Promise<void> = Promise.resolve();
  private swept: Promise<void> | undefined;
  private listsAt: ReturnType<typeof setTimeout> | null = null;
  /** GitHub asked to send nothing before this moment. */
  private sendFrom = 0;
  private finding: Promise<void> | null = null;
  readonly pictures: Pictures;

  constructor(private readonly world: World) {
    this.snapshot = { ...NOTHING, sample: world.sample ?? false };
    this.outbox = new Outbox({
      store: world.own,
      changed: (waiting) => {
        this.showWaiting(waiting);
        this.world.tell?.("outbox");
      },
      sent: async (capture, sha) => {
        await this.showSent(capture, sha);
        this.world.tell?.({ sent: capture.path, sha });
      },
    });
    this.pictures = new Pictures(world.pictures, async (sha) => {
      if (!this.hub || !this.account) throw new GitHubError("offline");
      return this.hub.bytes(this.account, sha);
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly get = (): Snapshot => this.snapshot;

  get engine(): Engine {
    return (this.engineNow ??= this.world.engine());
  }

  /**
   * Opens what the device holds. Nothing here waits for the network, and one
   * can capture before the notes are open: with many of them that takes a moment.
   */
  async start(): Promise<void> {
    try {
      const account = await this.world.own.get<Account>("state", "account");
      if (!account) {
        this.swept = this.world.sweep?.().catch(() => undefined);
        return this.show({ status: "out" });
      }
      await this.enter(account);
    } catch {
      // A private window, or a full or broken disk: the page says so and stays usable.
      this.show({ status: "broken" });
    }
  }

  /** Signs in on this device. The caller has already checked the token, the repository and the branch. */
  async signIn(account: Account): Promise<void> {
    // Not among notes that are just being deleted.
    await this.swept;
    await this.world.own.write([{ table: "state", key: "account", value: account }]);
    await this.enter(account);
    void this.refresh();
  }

  private async enter(account: Account): Promise<void> {
    this.account = account;
    this.hub = this.world.github(account.token);
    const [waiting, checked] = await Promise.all([this.outbox.waiting(), this.world.own.get<number>("state", "checked")]);
    this.showWaiting(waiting);
    this.opened = this.engine.open().then((opened) => {
      if (!this.account) return;
      this.startReader(this.account, opened, checked ?? 0);
    });
    this.show({ status: "in", place: placeOf(account) });
    await this.opened;
  }

  private startReader(account: Account, opened: Opened, checked: number): void {
    this.reader?.stop();
    const reader = new Reader({
      engine: this.engine,
      github: () => this.hub!,
      repo: account,
      branch: account.branch,
      ...(this.world.now ? { now: this.world.now } : {}),
      hooks: {
        notes: (changed, removed) => this.took(changed, removed),
        files: (files) => this.showFiles(files),
        state: (sync) => {
          if (sync.checked && sync.checked !== this.snapshot.sync.checked) void this.world.own.write([{ table: "state", key: "checked", value: sync.checked }]).catch(() => undefined);
          this.show({ sync });
        },
      },
    });
    this.reader = reader;
    this.notes.clear();
    for (const note of opened.notes) this.notes.set(note.path, note);
    this.showFiles(opened.files);
    reader.start(opened, checked);
  }

  private showFiles(files: Entry[]): void {
    this.papers = filesIn(files.map((file) => file.path));
    this.show({ files: new Map(files.map((file) => [file.path, file])), vault: this.makeVault() });
  }

  /**
   * Sends what waits and looks for what is new. It never throws: the snapshot
   * says what went wrong. When nobody asked for it, it keeps to the time
   * GitHub gave.
   */
  async refresh(asked = true): Promise<void> {
    if (this.snapshot.status !== "in") return;
    await Promise.all([this.send(asked), this.opened.then(() => this.reader?.refresh(asked)).catch(() => undefined)]);
    if (this.snapshot.sync.trouble === "missing" || this.snapshot.sending === "missing") await this.findNotes();
  }

  /** When the branch is gone, goes on with the one that holds the notes now. What waits is sent there. */
  private findNotes(): Promise<void> {
    return (this.finding ??= this.moveOn().catch(() => undefined).finally(() => (this.finding = null)));
  }

  private async moveOn(): Promise<void> {
    const { hub, account } = this;
    if (!hub || !account || (await hub.hasBranch(account, account.branch))) return;
    const branch = await findBranch(hub, await hub.repository(account));
    // Meanwhile somebody may have signed out or chosen a branch.
    if (branch && this.account?.branch === account.branch) await this.changeBranch(branch);
  }

  private async send(asked = false): Promise<void> {
    if (!this.hub || !this.account || this.snapshot.waiting.size === 0 || (!asked && this.now() < this.sendFrom)) return;
    this.sendFrom = 0;
    this.show({ sending: "now" });
    try {
      await this.outbox.send(this.hub, this.account, this.account.branch);
      this.show({ sending: "" });
    } catch (error) {
      if (error instanceof GitHubError && error.trouble === "wait") this.sendFrom = error.until;
      if (this.account) this.show({ sending: troubleOf(error) });
    }
  }

  /** Shows a capture GitHub has just taken, before the branch is read again. One it already had may be gone from there by now: only the branch can say. */
  private async showSent({ path, text }: { path: string; text: string }, sha: string): Promise<void> {
    if (sha) this.took(await this.engine.addSent({ path, sha, text }), []);
    this.reader?.forget();
    if (!sha) this.lookAgain().catch(() => undefined);
  }

  /** A look that starts after now, not one that may already have its answer. */
  private async lookAgain(): Promise<void> {
    await this.opened;
    const { reader } = this;
    await reader?.refresh(false).catch(() => undefined);
    if (reader === this.reader) await reader?.refresh(false).catch(() => undefined);
  }

  /** What another tab did: both show the same notes and the same queue. */
  async hear(news: Exclude<News, "out">): Promise<void> {
    if (!this.account) return;
    if (news !== "outbox") {
      const capture = this.snapshot.waiting.get(news.sent);
      return capture && this.showSent(capture, news.sha);
    }
    const waiting = await this.outbox.waiting();
    this.showWaiting(waiting);
    // What kept them waiting here is over when nothing waits.
    if (waiting.length === 0 && this.snapshot.sending !== "now") this.show({ sending: "" });
  }

  /** Lets go of a capture GitHub does not take. */
  async drop(path: string): Promise<void> {
    const capture = this.snapshot.waiting.get(path);
    if (capture) await this.outbox.drop(capture.id);
  }

  /** Keeps a thought: on this device before this comes back, on GitHub as soon as it can be. */
  async capture(text: string, day = ""): Promise<string> {
    const capture = makeCapture(text, { day, now: new Date(this.now()) });
    await this.outbox.keep(capture);
    void this.send().then(() => (this.snapshot.sending === "missing" ? this.findNotes() : undefined));
    return capture.path;
  }

  /** Makes sure a note's text is here. False when it cannot be. */
  async fetchNote(path: string): Promise<boolean> {
    await this.opened;
    return (await this.reader?.fetchNow(path)) ?? false;
  }

  /** The bytes of a file of the vault, straight from GitHub. */
  async file(path: string): Promise<ArrayBuffer> {
    const entry = this.snapshot.files.get(path);
    if (!entry || !this.hub || !this.account) throw new GitHubError("missing");
    return this.hub.bytes(this.account, entry.sha);
  }

  /** A new token for the same repository. The notes and what waits stay. */
  async renewToken(token: string): Promise<void> {
    if (!this.account) return;
    this.account = { ...this.account, token };
    this.hub = this.world.github(token);
    await this.world.own.write([{ table: "state", key: "account", value: this.account }]);
    void this.refresh();
  }

  /** Reads another branch of the same repository from now on. */
  async changeBranch(branch: string): Promise<void> {
    await this.opened;
    if (!this.account || branch === this.account.branch) return;
    this.reader?.stop();
    this.account = { ...this.account, branch };
    await this.world.own.write([{ table: "state", key: "account", value: this.account }]);
    const opened = await this.engine.open();
    if (!this.account) return;
    // The notes here are renewed by their hashes; the last answer about the other branch says nothing about this one.
    this.startReader(this.account, { ...opened, etag: "" }, 0);
    this.show({ place: placeOf(this.account) });
    void this.refresh();
  }

  /** The client of the one signed in, to look at branches with. */
  get github(): GitHub | null {
    return this.hub;
  }

  /**
   * Forgets everything on this device: the token, the notes, the index, the
   * pictures, the draft and what waits. This session is over afterwards; the
   * page starts anew for the next one. It throws when something is still there,
   * and can then be called again.
   */
  async signOut(): Promise<void> {
    this.reader?.stop();
    this.reader = null;
    this.account = null;
    this.hub = null;
    this.pictures.forget();
    if (this.listsAt) clearTimeout(this.listsAt);
    this.listsAt = null;
    this.notes.clear();
    this.drafts.clear();
    this.papers = [];
    // The token goes first, whatever happens to the rest.
    const own = await tried(this.world.own.destroy());
    // The other tabs let go of the notes, which can then be deleted.
    this.world.tell?.("out");
    // The engine is not asked: it may be busy for a long time. Late work finds it ended and starts no other.
    const engine = this.engineNow;
    engine?.end?.();
    const rest = await Promise.all([tried(engine && !engine.end ? engine.destroy() : undefined), tried(this.world.shared?.destroy()), tried(this.world.pictures.destroy())]);
    const failed = [own, ...rest].find((one) => one !== null);
    if (failed) throw failed;
    this.show({ ...NOTHING, status: "out", sample: this.snapshot.sample });
  }

  private now(): number {
    return (this.world.now ?? Date.now)();
  }

  private took(changed: NoteInfo[], removed: string[]): void {
    if (!this.account) return;
    for (const note of changed) this.notes.set(note.path, note);
    for (const path of removed) this.notes.delete(path);
    // On a first visit notes arrive many times a second; the lists are made anew now and then.
    const wait = this.world.gather ?? Math.min(2000, 150 + this.notes.size / 5);
    this.listsAt ??= setTimeout(() => {
      this.listsAt = null;
      this.show({ vault: this.makeVault() });
    }, wait);
  }

  private showWaiting(waiting: Waiting[]): void {
    if (!this.account) return;
    this.drafts.clear();
    for (const capture of waiting) this.drafts.set(capture.path, readNote(capture.path, "", capture.text).info);
    this.show({ waiting: new Map(waiting.map((capture) => [capture.path, capture])), vault: this.makeVault() });
  }

  private makeVault(): Vault {
    return new Vault([...this.notes.values(), ...[...this.drafts.values()].filter((note) => !this.notes.has(note.path))], this.papers);
  }

  private show(change: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

/** What went wrong with `work`, or null. */
const tried = (work: Promise<void> | undefined): Promise<Error | null> =>
  Promise.resolve(work).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error : new Error("Not everything could be deleted")),
  );

const placeOf = ({ owner, name, branch }: Account) => ({ owner, name, branch });
