// The browser preview's history and agents:
// every write is a version of its note, as every op is a commit in the core,
// and a note's versions go with it when it moves. What the chat's and the
// brainstorm's stand-ins write as an agent is kept as versions in the
// agent's session (agent-sessions.ts), notes, boards and decks alike, so History
// lists the session and undoing it reverts all of it, newest first, as the
// core does with git. Agents that connect over MCP need a vault on disk, so
// the preview has no proposals but those put there (memory-proposals.ts).

import type { AgentAccess, AgentMark, AgentMode, AgentPolicy, AgentPolicyView, Checkpoint, DeckFile, Digest, NewNote, NoteFile, NoteMeta, Proposal, ProposalPart, Renamed, ServerTest, SessionInfo, SettledPart, Undone, UndonePage, VaultRestore } from "../../../lib/vault/types";
import { ended, timeOf } from "../../agents/policy";
import type { Happened, HappenedAsk } from "../../../lib/vault/happened-types";
import type { Brainstormed, Idea } from "../../chat/types";
import { blame } from "./agent-blame";
import type { Held, StandIn } from "./agents-at-work";
import { chatFile, digestIn, sessionEdits, sessionsIn, trustedAt, type Agent } from "./agent-sessions";
import { happenedIn } from "./happened";
import { deckHead } from "./memory-decks";
import { MemoryDiagrams } from "./memory-diagrams";
import { mergedInto, pendingOf, proposalFor, textOf, waitsOn } from "./memory-proposals";
import { addFiles, below, boardTitle, group, writeCanvas, type Canvas } from "./memory-extras";
import type { Version } from "./stored";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { newId } from "./vault-text";

/** How many versions the preview keeps of each note or board. */
export const MAX_VERSIONS = 30;
/** Changes to one note within this span count as one version, like the core's batched commits. */
const BATCH_MS = 30_000;
/** The most ideas one brainstorm places (kasten-core `MAX_IDEAS`). */
const MAX_IDEAS = 20;
/** Inside a section around its cards; its label gets as much again on top. */
const PAD = 40;

/** The project a board belongs to: `projects/<p>/boards/…`. */
const projectOf = (board: string) => /^projects\/([^/]+)\/boards\/./.exec(board)?.[1] ?? null;

export class MemoryAgents extends MemoryDiagrams {
  /** The verb for the next version, when it is not an edit or create. */
  protected verb: string | null = null;
  /** The note being renamed, whose next version says so. */
  private renaming: { path: string; old: string; text: string } | null = null;

  /** Links are being rewritten after a page they lead to: nobody works on the pages that hold them. */
  private following = false;

  protected override keep(before: readonly NoteMeta[], after: readonly NoteMeta[], moved?: ReadonlyMap<string, string>): string[] {
    this.following = true;
    try {
      return super.keep(before, after, moved);
    } finally {
      this.following = false;
    }
  }

  protected override put(path: string, text: string): NoteFile {
    const was = this.data.files[path]?.text;
    const existed = was !== undefined;
    const note = super.put(path, text);
    const list = ((this.data.versions ??= {})[path] ??= []);
    const last = list[list.length - 1];
    const renamed = this.renaming?.path === path ? this.renaming : null;
    if (renamed) this.renaming = null;
    // A renamed note was taken from its old place before this write.
    const before = was ?? renamed?.text;
    const summary = renamed ? `rename: ${renamed.old} → ${note.meta.title}` : `${this.verb ?? (existed ? "edit" : "create")}: ${note.meta.title}`;
    // The first version of a note that was there already keeps what it was, or nothing could say what changed.
    // An agent's version stays its own, and a named one what it was named for: a person's edit after it is a new one.
    if (!renamed && !this.verb && last && existed && !last.session && !last.label && last.summary.startsWith("edit:") && this.now() - last.time < BATCH_MS) {
      last.text = text;
      last.time = this.now();
      if (!this.following) delete last.followed;
    } else this.keepVersion(path, { id: newId(this.now()), time: this.now(), summary, text, ...(before !== undefined && !last ? { before } : {}), ...(this.following ? { followed: true } : {}) });
    this.persist();
    return note;
  }

  override async rename(path: string, title: string): Promise<Renamed> {
    const { meta, text } = this.get(path);
    this.renaming = { path, old: meta.title, text };
    try {
      return await super.rename(path, title);
    } finally {
      this.renaming = null;
    }
  }

  protected override carry(from: string, to: string): void {
    const versions = this.data.versions;
    if (versions?.[from]) {
      versions[to] = [...versions[from], ...(versions[to] ?? [])];
      delete versions[from];
    }
    if (this.renaming?.path === from) this.renaming.path = to;
  }

  async proposals(): Promise<Proposal[]> {
    return (this.data.proposals ?? []).map((p) => ({ ...p }));
  }

  /** Puts an agent's change to a page's text there, to look at and to test with. */
  propose(path: string, wants: { after: string; client?: string; session?: string; note?: string }): Proposal {
    const note = this.get(path);
    const made = proposalFor(newId(this.now()), this.now(), note.meta, splitFrontmatter(note.text).body, wants);
    (this.data.proposals ??= []).push(made);
    this.persist();
    return made;
  }

  async acceptProposal(id?: string): Promise<unknown> {
    const { before, after } = textOf(pendingOf(this.data, id));
    return this.settleProposalPart(id!, { base: before, body: after, rest: null });
  }

  async acceptProposalHunks(id?: string, body?: string): Promise<unknown> {
    const { before } = textOf(pendingOf(this.data, id));
    return this.settleProposalPart(id!, { base: before, body: body!, rest: null });
  }

  async settleProposalPart(id: string, part: ProposalPart): Promise<SettledPart> {
    const pending = pendingOf(this.data, id);
    const { path } = textOf(pending);
    const page = this.get(path);
    const now = splitFrontmatter(page.text).body;
    const text = part.body === null ? now : mergedInto(part.base, part.body, now);
    const waits = waitsOn(pending, part, text);
    const written = text === now ? null : await this.agentWrites(pending, path, text, page.hash);
    const decision = this.decided(id, waits);
    return { note: part.body === null ? null : (written ?? page), commit: written && this.data.versions![path]!.at(-1)!.id, decision, waits };
  }

  async rejectProposal(id?: string): Promise<void> {
    this.decided(pendingOf(this.data, id).id, null);
  }

  /** Writes a page's text as a change of its own, in the agent's session. */
  private async agentWrites({ client, session }: Agent, path: string, body: string, hash: string): Promise<NoteFile> {
    this.verb = "edit";
    try {
      const { note } = await this.saveBody(path, body, hash);
      Object.assign(this.data.versions![path]!.at(-1)!, { client, session });
      return note;
    } finally {
      this.verb = null;
    }
  }

  /** Puts what still waits in a proposal's place, or takes it off the list; answers what undoes that. */
  private decided(id: string, waits: Proposal | null): string {
    const list = this.data.proposals!;
    const decision = newId(this.now());
    (this.data.decisions ??= {})[decision] = list;
    this.data.proposals = list.flatMap((p) => (p.id !== id ? [p] : waits ? [waits] : []));
    this.persist();
    return decision;
  }

  /** Has a decided change wait again. Whether `decision` was one. */
  protected undoDecision(decision: string): boolean {
    const list = this.data.decisions?.[decision];
    if (!list) return false;
    this.data.proposals = list;
    delete this.data.decisions![decision];
    this.persist();
    return true;
  }

  async sessions(limit = 50): Promise<SessionInfo[]> {
    return sessionsIn(this.data.versions ?? {}, limit).map((s) => this.withTrust(s));
  }

  async activityDigest(since: number): Promise<Digest> {
    return digestIn(this.data.versions ?? {}, since);
  }

  async happened(ask: HappenedAsk): Promise<Happened> {
    return happenedIn(this.data, await this.list(), ask, this.now());
  }

  /** Reverts a session's versions newest first, each as a new version; a
   * note or board changed since stops it, as the core stops at a conflict. */
  async undoSession(session: string): Promise<Undone> {
    return this.undoEdits(session);
  }

  /** The same for one page. A version here is of one page, so none has to be left for the others it changed. */
  async undoSessionPage(session: string, path: string): Promise<UndonePage> {
    return { ...(await this.undoEdits(session, path)), together: 0 };
  }

  private async undoEdits(session: string, only?: string): Promise<Undone> {
    const reverted: string[] = [];
    for (const { path, version, before } of sessionEdits(this.data.versions ?? {}, session)) {
      if (only !== undefined && path !== only) continue;
      const stop = (detail: string): Undone => ({ reverted, conflict: { commit: version.id, summary: version.summary, path, detail } });
      const board = path.endsWith(".canvas");
      const deck = path.endsWith(".deck");
      const current = (board ? this.data.boards?.[path] : deck ? this.data.decks?.[path] : this.data.files[path]?.text) ?? null;
      if (current !== version.text) return stop("It changed after the session wrote it");
      const made = version.summary.startsWith("create:");
      // A board's or a deck's version keeps it as it was; a note's is the version before.
      const back = version.before !== undefined ? version.before : before?.text;
      if (!made && typeof back !== "string") return stop("The preview no longer keeps the version before it");
      // Written without a version of its own: the undo's version follows.
      if (made) await this.trash(path);
      else if (board) this.data.boards![path] = back!;
      else if (deck) this.data.decks![path] = back!;
      else super.put(path, back!);
      const text = made ? null : back!;
      this.keepVersion(path, { id: newId(this.now()), time: this.now(), summary: `undo: ${version.summary}`, text, undoes: version.id, ...(board || deck ? { before: current } : {}) });
      reverted.push(version.id);
    }
    this.persist();
    return { reverted, conflict: null };
  }

  /** An agent's new note with its body, which ends in a newline as the
   * core writes it (an empty one keeps the new note's own): its versions
   * carry the agent's session. */
  async agentCreate(agent: Agent, note: NewNote, body: string): Promise<NoteFile> {
    const known = new Set(Object.values(this.data.versions ?? {}).flatMap((list) => list.map((v) => v.id)));
    const made = await this.create(note);
    const text = body.trim() ? (body.endsWith("\n") ? body : `${body}\n`) : null;
    const saved = text === null ? made : (await this.saveBody(made.meta.path, text, made.hash)).note;
    for (const version of this.data.versions?.[made.meta.path] ?? []) if (!known.has(version.id)) Object.assign(version, agent);
    this.persist();
    return saved;
  }

  /** A page's text written by `agent`: a version of its own in the page's history. */
  async agentEdit(agent: Agent, path: string, body: string): Promise<NoteFile> {
    this.verb = "edit";
    try {
      const { note } = await this.saveBody(path, body, this.get(path).hash);
      Object.assign(this.data.versions![path]!.at(-1)!, agent);
      this.persist();
      return note;
    } finally {
      this.verb = null;
    }
  }

  /** The core's `brainstorm`: a card for each idea, in the board's project
   * or else the inbox, put on the board in a grid, and a section called
   * `label` around them below what is there, all as `agent`. */
  async brainstorm(agent: Agent, board: string, label: string, ideas: readonly Idea[], date: string): Promise<Brainstormed> {
    const kept = ideas.filter((idea) => idea.title.trim());
    if (kept.length === 0) throw new Error("A brainstorm needs at least one idea with a title");
    if (kept.length > MAX_IDEAS) throw new Error(`A brainstorm places at most ${MAX_IDEAS} ideas, not ${kept.length}`);
    this.canvas(board);
    const project = projectOf(board);
    const cards: string[] = [];
    for (const idea of kept) cards.push((await this.agentCreate(agent, { kind: "card", title: idea.title.trim(), date, project }, idea.text.trim())).meta.path);
    const { nodes } = this.agentEditBoard(agent, board, (canvas) => {
      const [x, y] = below(canvas);
      const added = addFiles(canvas, cards, [x + PAD, y + 2 * PAD]);
      const n = added.created.length;
      return [added, `add ${n} card${n === 1 ? "" : "s"}`];
    });
    const name = label.trim() || "Brainstorm";
    const section = this.agentEditBoard(agent, board, (canvas) => [group(canvas, nodes, name), `section ${name}`]);
    return { session: agent.session, cards, section };
  }

  /** An agent's edit of a board, kept as a version of its session with the
   * board as it was: a person's board edits keep no versions here. */
  private agentEditBoard<T>(agent: Agent, path: string, edit: (canvas: Canvas) => [T, string]): T {
    const before = this.data.boards?.[path] ?? null;
    const canvas = this.canvas(path);
    const [result, what] = edit(canvas);
    const text = writeCanvas(canvas);
    (this.data.boards ??= {})[path] = text;
    this.keepVersion(path, { id: newId(this.now()), time: this.now(), summary: `board: ${what} on ${boardTitle(path, canvas)}`, text, before, ...agent });
    this.persist();
    return result;
  }

  /** An agent's edit of a deck, kept as a version of its session with the deck as it was (as a board's is): a person's
   * saves of a deck keep none here. Nothing is written when the text is the deck's already. */
  async agentEditDeck(agent: Agent, path: string, text: string, summary: string): Promise<DeckFile> {
    deckHead(text);
    const before = this.data.decks?.[path];
    if (before === undefined) throw new Error(`No deck at ${path}`);
    if (before !== text) {
      this.data.decks![path] = text;
      this.keepVersion(path, { id: newId(this.now()), time: this.now(), summary: `deck: ${summary}`, text, before, ...agent });
      this.persist();
    }
    return this.deck(path);
  }

  /** Adds versions the samples come with, for pages that have none. */
  addVersions(versions: Record<string, Version[]>): void {
    this.data.versions = { ...versions, ...this.data.versions };
  }

  /** Adds a version, keeping the latest MAX_VERSIONS and those with a name. */
  protected keepVersion(path: string, version: Version): void {
    const list = ((this.data.versions ??= {})[path] ??= []);
    list.push(version);
    while (list.length > MAX_VERSIONS) {
      const oldest = list.findIndex((v) => !v.label);
      if (oldest < 0 || oldest === list.length - 1) break;
      list.splice(oldest, 1);
    }
  }

  /** A chat transcript kept as a note in chats/ (the core's `save_chat`). */
  async saveChat(title: string, markdown: string): Promise<NoteFile> {
    const { stem, text } = chatFile(title, markdown, this.now());
    return this.put(this.freePath("chats", stem), text);
  }

  /** Who seems to be at work (agents-at-work.ts), set by whoever opens the preview. */
  atWork: StandIn[] = [];
  /** What the person set for them, kept while the page is open. */
  protected readonly held: Held = { access: new Map(), own: new Set() };

  protected withTrust(session: SessionInfo): SessionInfo {
    const until = trustedAt(this.data.trust, this.now())[session.id];
    return until ? { ...session, trustedUntil: until } : session;
  }

  async trustSession(session: string, minutes = 60): Promise<void> {
    const now = this.now();
    this.keepTrust({ ...trustedAt(this.data.trust, now), [session]: now + minutes * 60_000 });
  }

  async trustedSessions(): Promise<Record<string, number>> {
    return trustedAt(this.data.trust, this.now());
  }

  /** Trust outlives a reload, as the core's file of it does. */
  private keepTrust(trust: Record<string, number>): void {
    this.data.trust = trust;
    this.persist();
  }

  async untrustSession(session: string): Promise<void> {
    this.keepTrust(Object.fromEntries(Object.entries(this.data.trust ?? {}).filter(([id]) => id !== session)));
  }

  async setAgentAccess(client: string, access: AgentAccess): Promise<void> {
    if (access === "on") this.held.access.delete(client);
    else this.held.access.set(client, access);
  }

  async setAgentOwnMode(client: string, mode: "review" | null): Promise<void> {
    if (mode) this.held.own.add(client);
    else this.held.own.delete(client);
  }

  async testAgentServer(): Promise<ServerTest> {
    return { ok: false, tools: 0, message: "Agents connect to the desktop app. The browser preview has no server for them." };
  }

  /** How much agents may do, kept while the page is open: the preview's stand-in agents have no MCP to hold back. */
  private policy: AgentPolicy = { mode: "balanced", until: null, projects: {} };

  async agentPolicy(): Promise<AgentPolicyView> {
    const now = this.now();
    // A time box that has run out is over, for the vault and for a project.
    const holds = (mode: AgentMode): AgentMode => (mode === "autonomous" && ended(this.policy.until, now) ? "balanced" : mode);
    return {
      mode: this.policy.mode,
      until: this.policy.until,
      projects: { ...this.policy.projects },
      active: holds(this.policy.mode),
      autonomousProjects: Object.entries(this.policy.projects)
        .filter(([, mode]) => holds(mode) === "autonomous")
        .map(([folder]) => folder),
    };
  }

  async setAgentPolicy(policy: AgentPolicy): Promise<AgentPolicyView> {
    if (policy.until && timeOf(policy.until) === null) throw new Error(`“${policy.until}” is not a date and time (for example 2026-12-01 18:00)`);
    this.policy = { mode: policy.mode, until: policy.until || null, projects: { ...policy.projects } };
    return this.agentPolicy();
  }

  async checkpoints(): Promise<Checkpoint[]> {
    return [];
  }

  async restoreToCheckpoint(_id: string): Promise<VaultRestore> {
    throw new Error("The browser preview keeps no restore points");
  }

  /** The lines an agent wrote that nobody has edited or accepted since
   * (agent-blame.ts). */
  async agentMarks(path: string): Promise<AgentMark[]> {
    return this.data.files[path] ? blame(this.data.versions?.[path] ?? []) : [];
  }

  /** Keeps the agent's writing as it stands: a version of its own, as the
   * core's accept commit, when there is anything to accept. */
  async acceptAgentMarks(path: string): Promise<void> {
    if ((await this.agentMarks(path)).length === 0) return;
    const note = this.get(path);
    this.keepVersion(path, { id: newId(this.now()), time: this.now(), summary: `accept: ${note.meta.title}`, text: note.text });
    this.persist();
  }

  async agentMarked(paths: string[]): Promise<string[]> {
    const marked: string[] = [];
    for (const path of paths) if ((await this.agentMarks(path)).length > 0) marked.push(path);
    return marked;
  }
}
