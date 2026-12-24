// Everything the screens show and everything a person can do, without any
// drawing: signing in and out, reading, capturing. The screens read one
// snapshot of it and are told when there is a new one.

import { makeCapture } from "../capture/file";
import { readNote, type NoteInfo } from "../core/note";
import { Vault } from "../core/vault";
import type { Opened } from "../engine/library";
import type { Engine } from "../engine/protocol";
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

/** What the session needs of the world outside: real in the page, made up in the tests and for the sample notes. */
export interface World {
  /** The token, the settings, the draft and what waits to be sent. */
  own: Store;
  /** What another app shared, taken care of here so that signing out clears it too. */
  shared?: Store;
  /** Pictures that were seen. */
  pictures: Store;
  engine: () => Engine;
  github: (token: string) => GitHub;
  /** Tells the other open tabs that this device is signed out. */
  left?: () => void;
  sample?: boolean;
  now?: () => number;
  /** How long to gather new notes before the lists are made anew. */
  gather?: number;
}

const QUIET: SyncState = { phase: "idle", done: 0, total: 0, until: 0, trouble: null, checked: 0 };
const NOTHING: Snapshot = { status: "starting", sample: false, place: null, vault: new Vault([]), files: new Map(), sync: QUIET, waiting: new Map(), sending: "" };
export const OWN_TABLES = ["state", "outbox"] as const;

export class Session {
  private snapshot: Snapshot;
  private readonly listeners = new Set<() => void>();
  private readonly notes = new Map<string, NoteInfo>();
  private readonly drafts = new Map<string, NoteInfo>();
  private account: Account | null = null;
  private hub: GitHub | null = null;
  private engineNow: Engine | null = null;
  private reader: Reader | null = null;
  private outbox: Outbox;
  private opened: Promise<void> = Promise.resolve();
  private listsAt: ReturnType<typeof setTimeout> | null = null;
  readonly pictures: Pictures;

  constructor(private readonly world: World) {
    this.snapshot = { ...NOTHING, sample: world.sample ?? false };
    this.outbox = new Outbox({
      store: world.own,
      changed: (waiting) => this.showWaiting(waiting),
      sent: async (capture, sha) => {
        this.took(await this.engine.addSent({ path: capture.path, sha, text: capture.text }), []);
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
      if (!account) return this.show({ status: "out" });
      await this.enter(account);
    } catch {
      // A private window, or a full or broken disk: the page says so and stays usable.
      this.show({ status: "broken" });
    }
  }

  /** Signs in on this device. The caller has already checked the token, the repository and the branch. */
  async signIn(account: Account): Promise<void> {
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
      this.show({ files: filesOf(opened.files) });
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
        files: (files) => this.show({ files: filesOf(files) }),
        state: (sync) => {
          if (sync.checked && sync.checked !== this.snapshot.sync.checked) void this.world.own.write([{ table: "state", key: "checked", value: sync.checked }]).catch(() => undefined);
          this.show({ sync });
        },
      },
    });
    this.reader = reader;
    this.notes.clear();
    for (const note of opened.notes) this.notes.set(note.path, note);
    this.show({ vault: this.makeVault() });
    reader.start(opened, checked);
  }

  /** Sends what waits, then looks for what is new. It never throws: the snapshot says what went wrong. */
  async refresh(): Promise<void> {
    if (this.snapshot.status !== "in") return;
    await Promise.all([this.send(), this.opened.then(() => this.reader?.refresh()).catch(() => undefined)]);
  }

  private async send(): Promise<void> {
    if (!this.hub || !this.account || this.snapshot.waiting.size === 0) return;
    this.show({ sending: "now" });
    try {
      await this.outbox.send(this.hub, this.account, this.account.branch);
      this.show({ sending: "" });
    } catch (error) {
      if (this.account) this.show({ sending: troubleOf(error) });
    }
  }

  /** Keeps a thought: on this device before this comes back, on GitHub as soon as it can be. */
  async capture(text: string, day = ""): Promise<string> {
    const capture = makeCapture(text, { day, now: new Date(this.now()) });
    await this.outbox.keep(capture);
    void this.send();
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
    // The notes here are renewed by their hashes; the last answer about the other branch says nothing about this one.
    this.startReader(this.account, { ...(await this.engine.open()), etag: "" }, 0);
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
   * page starts anew for the next one.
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
    // The token goes first, whatever happens to the rest.
    await this.world.own.destroy();
    await Promise.all([this.engine.destroy(), this.world.shared?.destroy()]);
    await this.world.pictures.destroy();
    this.world.left?.();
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
    return new Vault([...this.notes.values(), ...[...this.drafts.values()].filter((note) => !this.notes.has(note.path))]);
  }

  private show(change: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

const placeOf = ({ owner, name, branch }: Account) => ({ owner, name, branch });
const filesOf = (files: Entry[]) => new Map(files.map((file) => [file.path, file]));
