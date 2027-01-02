// The vault client as the window uses it, with drafts (drafts.ts) in front:
// a call about a draft that has no page yet answers as an empty page would,
// the first input makes the page (with that input, in one commit), and
// every later call about the draft goes to the page it became. The table
// below says what each call does with a draft; the compiler makes sure no
// call is left out when the client grows.

import { localStamp } from "../templates/template-vars";
import type { AGENT_MODE_RULES } from "../../lib/vault/agent-mode-types";
import type { AGENTS_NOW_RULES } from "../../lib/vault/agents-now-types";
import { ANNOTATION_RULES } from "../../lib/vault/annotation-types";
import type { AUTOMATION_RULES } from "../../lib/vault/automation-types";
import type { BATCH_RULES } from "../../lib/vault/batch-types";
import type { TAG_CHANGE_RULES } from "../../lib/vault/tag-change-types";
import type { BUNDLE_RULES } from "../../lib/vault/bundle-types";
import type { COLLECTION_RULES } from "../../lib/vault/collection-types";
import type { DraftRule as Rule } from "../../lib/vault/draft-rule";
import type { HEALTH_RULES } from "../../lib/vault/health-types";
import { HIDDEN_RULES } from "../../lib/vault/hidden-types";
import type { JOURNAL_RULES } from "../../lib/vault/journal-types";
import type { PLAN_RULES } from "../../lib/vault/plan-types";
import { MOVE_RULES } from "../../lib/vault/move-types";
import { PROJECT_RULES } from "../../lib/vault/project-types";
import type { DESK_RULES } from "../../lib/vault/desk-types";
import type { REFERENCE_RULES } from "../../lib/vault/reference-types";
import type { RESCUE_RULES } from "../../lib/vault/rescue-types";
import type { REVISION_RULES } from "../../lib/vault/revision-types";
import type { SEARCH_RULES } from "../../lib/vault/search-types";
import type { TASK_RULES } from "../../lib/vault/task-types";
import type { NewNote, NoteFile, Placed, Saved, VaultClient } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { DRAFT_HASH, draftFile, draftSpec, dropDraft, isDraft, madeOf, markMade, nowAt } from "./drafts";

type Fn = (...args: never[]) => unknown;
export type MethodName = { [K in keyof VaultClient]-?: NonNullable<VaultClient[K]> extends Fn ? K : never }[keyof VaultClient];

// What each rule means: lib/vault/draft-rule.ts.
const none = { empty: () => [] };

/** The names of a feature's calls, all of which are never given a draft. */
type AllPass<T extends Record<string, "pass">> = keyof T;

/**
 * The calls that are never given a draft. They pass through as they are, so
 * they are named for the compiler alone and the window does not load the
 * list: a new call has to stand here or in the table below.
 */
type Passed =
  | "list" | "missingTemplates" | "addStarterTemplates" | "kits" | "addKit" | "addTour" | "projectContents" | "journal" | "search" | "searchThings"
  | "listTrash" | "readTrashed" | "emptyTrash" | "restore" | "restoreBoard" | "restoreDeck" | "capture" | "dayMentions" | "tasks" | "nameVersion"
  | "namedVersions" | "restoreVault" | "commitEdits" | "status" | "startHistory" | "pushNow" | "getConfig" | "setConfig" | "verify" | "noteStats"
  | "tagSchemas" | "setTagViews" | "setTagProperties" | "tagFormulas" | "checkFormula" | "saveAsset" | "boards" | "board" | "createBoard"
  | "createBoardFrom" | "boardTemplates" | "saveBoardTemplate" | "renameBoard" | "moveBoard" | "duplicateBoard" | "addSticky" | "connect" | "group"
  | "boardApply" | "decks" | "deck" | "searchSlides" | "references" | "createDeck" | "moveDeck" | "saveDeck" | "saveDecks" | "deckTemplates"
  | "createDeckTemplate" | "layoutLibrary" | "libraryLayout" | "saveLibraryLayout" | "removeLibraryLayout" | "brandKit" | "saveBrandKit"
  | "mathMacros" | "voice" | "voiceSound" | "saveVoice" | "removeVoice" | "saveAiAction" | "saveMathMacros" | "diagrams" | "diagram"
  | "diagramPreview" | "diagramDraftSvg" | "createDiagram" | "importDiagram" | "saveDiagram" | "saveDiagramPreview" | "renameDiagram" | "moveDiagram"
  | "duplicateDiagram" | "restoreDiagram" | "animations" | "animation" | "createAnimation" | "editAnimation" | "trashAnimation" | "restoreAnimation"
  | "animationKnown" | "allowAnimation" | "animationsToDraw" | "proposals" | "acceptProposal" | "acceptProposalHunks" | "settleProposalPart"
  | "rejectProposal" | "sessions" | "activityDigest" | "happened" | "undoSession" | "trustSession" | "trustedSessions" | "commitChanges" | "watch" | "importSource"
  | "readAsset" | "assetTables" | "assetTable" | "addAsset" | "assets" | "asset" | "setAssetMeta" | "assetThumb" | "assetUsage" | "assetsUsage" | "trashAssets" | "restoreAssets"
  | "saveDownload" | "readSource" | "sources" | "highlights" | "allHighlights" | "addHighlight" | "editHighlight" | "removeHighlight"
  | "highlightCard" | "addHighlights" | "putBackHighlights" | "rereadHighlights" | "renameSource" | "trashSource" | "restoreSource" | "sourceNotes"
  | "fetchSource" | "planImport" | "importNotes" | "cancelImport" | "onImportProgress" | "undoCommit" | "findUnder" | "replaceUnder" | "findWithin"
  | "replaceWithin" | "graph" | "projectBack" | "restoreProjectTo"
  | AllPass<typeof AGENT_MODE_RULES>
  | AllPass<typeof AGENTS_NOW_RULES>
  | AllPass<typeof AUTOMATION_RULES>
  | AllPass<typeof BATCH_RULES>
  | AllPass<typeof TAG_CHANGE_RULES>
  | AllPass<typeof BUNDLE_RULES>
  | AllPass<typeof COLLECTION_RULES>
  | AllPass<typeof HEALTH_RULES>
  | AllPass<typeof DESK_RULES>
  | AllPass<typeof JOURNAL_RULES>
  | AllPass<typeof PLAN_RULES>
  | AllPass<typeof REFERENCE_RULES>
  | AllPass<typeof RESCUE_RULES>
  | AllPass<typeof REVISION_RULES>
  | AllPass<typeof SEARCH_RULES>
  | AllPass<typeof TASK_RULES>;

const RULES = {
  notesAt: "own",
  saveAsTemplate: "make",
  read: "own",
  create: "own",
  saveBody: "own",
  setTask: "make",
  setMeta: "own",
  rename: "own",
  move: "own",
  moveToInbox: "make",
  nest: "own",
  reorderChildren: "own",
  convert: "own",
  pageToProject: "make",
  duplicate: "make",
  trash: "own",
  applyTemplate: "own",
  backlinks: none,
  mentions: "own",
  related: none,
  noteTasks: "own",
  history: none,
  version: "own",
  restoreVersion: "make",
  updateProps: "make",
  setTags: "make",
  replaceSection: "make",
  append: "make",
  nameBlock: "make",
  addToBoard: "own",
  boardsWith: none,
  agentMarks: none,
  acceptAgentMarks: { empty: () => undefined },
  agentMarked: "own",
  // The rows of the features that bring their own calls (lib/vault/*-types.ts).
  ...PROJECT_RULES,
  ...ANNOTATION_RULES,
  ...HIDDEN_RULES,
  ...MOVE_RULES,
} satisfies Partial<Record<Passed, "pass">> & Record<Exclude<MethodName, Passed>, Rule>;

type Own = { [K in keyof typeof RULES]: (typeof RULES)[K] extends "own" ? K : never }[keyof typeof RULES];

export interface DraftHooks {
  /** The draft at `draft` became `note`: tabs and lists follow it. */
  onMade(draft: string, note: NoteFile): void;
  /** The person's day, YYYY-MM-DD. */
  today?: () => string;
  /** Has the page at `parent` ready to hold the one a draft becomes (as-project.ts), and says where it is then. */
  inside?: (parent: string) => Promise<string>;
}

/** What a draft of a journal day needs; loaded with the first one. */
const days = () => import("../journal/day-draft");

const placed = (note: NoteFile): Placed => ({ ...note, moves: [], relinked: [] });

export function withDrafts(client: VaultClient, hooks: DraftHooks): VaultClient {
  const making = new Map<string, Promise<NoteFile>>();
  const today = hooks.today ?? (() => localStamp());
  /** The body each journal day's draft was shown with (its template's): what is typed is typed on that. */
  const shown = new Map<string, string>();

  /** The empty page a draft is, or what the day's page will start with. */
  async function blank(path: string): Promise<NoteFile> {
    const { day, project } = draftSpec(path) ?? {};
    const starts = day ? await days().then((d) => d.dayText(client, day, project)) : "";
    if (day) shown.set(path, splitFrontmatter(starts).body);
    return draftFile(path, starts);
  }

  /** The page a draft was opened in, as it is by now: written itself, and ready to hold another. Nothing when the first input says where the page goes. */
  async function within({ parent }: Partial<NewNote>, first: Partial<NewNote>): Promise<Partial<NewNote>> {
    if (!parent || first.parent !== undefined || first.project !== undefined) return {};
    const at = await real(parent);
    return { parent: (await hooks.inside?.(at)) ?? at };
  }

  /** Makes the draft's page, once, with what its first input brings. */
  function make(path: string, first: Partial<NewNote> = {}): Promise<NoteFile> {
    const done = madeOf(path);
    if (done) return Promise.resolve(done);
    let pending = making.get(path);
    if (!pending) {
      const spec = draftSpec(path) ?? { kind: "page", title: "" };
      const { day, ...plain } = spec;
      const page = day ? days().then((d) => d.makeDay(client, day, shown.get(path) ?? "", first, plain.project)) : within(plain, first).then((home) => client.create({ ...plain, ...home, date: today(), ...first }));
      pending = page.then((note) => {
        markMade(path, note);
        hooks.onMade(path, note);
        return note;
      });
      making.set(path, pending);
      const settled = () => void making.delete(path);
      pending.then(settled, settled);
    }
    return pending;
  }

  /** A draft with no page yet, and none on the way. */
  const untouched = (path: string | null | undefined): path is string => typeof path === "string" && isDraft(path) && !madeOf(path) && !making.has(path);
  /** Where a call about `path` goes: a draft's page, made if need be. */
  const real = async (path: string) => (isDraft(path) ? (await make(path)).meta.path : path);
  /** The hash to check a change against: a draft's page was made a moment ago, so what the page last read of it says nothing. */
  const baseOf = (path: string, hash: string | undefined) => (hash === undefined || hash === DRAFT_HASH || isDraft(path) ? undefined : hash);
  /** The paths that have notes, a made draft's by its page. */
  const known = (paths: string[]) => paths.filter((p) => !isDraft(p) || madeOf(p)).map(nowAt);

  const own: Pick<VaultClient, Own> = {
    notesAt: (paths) => client.notesAt(known(paths)),
    agentMarked: (paths) => client.agentMarked(known(paths)),
    read: async (path) => (untouched(path) ? blank(path) : client.read(await real(path))),
    noteTasks: async (path) => (untouched(path) ? { note: await blank(path), tasks: [] } : client.noteTasks(await real(path))),
    create: async (note) => client.create(note.parent && isDraft(note.parent) ? { ...note, parent: await real(note.parent) } : note),
    async saveBody(path, body, base) {
      // A day another way made meanwhile has more in its page than what was typed here.
      const done = (note: NoteFile): Saved => ({ status: shown.has(path) && splitFrontmatter(note.text).body !== body ? "merged" : "written", note });
      if (untouched(path)) return done(await make(path, { body }));
      const at = await real(path);
      const was = shown.get(path);
      if (base === DRAFT_HASH && was !== undefined) return done(await days().then((d) => d.saveDay(client, at, was, body)));
      // Typed on the empty draft while another input made the page: it
      // builds on the page as it is, when that has no text yet.
      if (base === DRAFT_HASH) {
        const current = await client.read(at);
        base = splitFrontmatter(current.text).body.trim() ? madeOf(path)!.hash : current.hash;
      }
      return client.saveBody(at, body, base);
    },
    async setMeta(path, key, value, baseHash) {
      if (untouched(path) && (key === "icon" || key === "title")) return value === null ? blank(path) : make(path, key === "icon" ? { icon: value } : { title: value });
      return client.setMeta(await real(path), key, value, baseOf(path, baseHash));
    },
    rename: async (path, title, baseHash) => (untouched(path) ? { note: await make(path, { title }), relinked: [] } : client.rename(await real(path), title, baseOf(path, baseHash))),
    applyTemplate: async (path, template, date) => (untouched(path) ? make(path, { template, date }) : client.applyTemplate(await real(path), template, date)),
    move: async (path, project) => (untouched(path) ? placed(await make(path, { project })) : client.move(await real(path), project)),
    async nest(path, parent) {
      const under = parent === null ? null : await real(parent);
      return untouched(path) ? placed(await make(path, { parent: under })) : client.nest(await real(path), under);
    },
    reorderChildren: async (parent, ids) => client.reorderChildren(await real(parent), ids),
    convert: async (path, kind) => (untouched(path) ? placed(await make(path, { kind })) : client.convert(await real(path), kind)),
    async trash(path) {
      // A draft never written in goes without a trace.
      if (untouched(path)) {
        dropDraft(path);
        return "";
      }
      return client.trash(await real(path));
    },
    moveBlocks: async (path, base, lines, to) => client.moveBlocks(await real(path), base, lines, "path" in to ? { path: await real(to.path) } : to),
    mergeNotes: async (into, from) => client.mergeNotes(await real(into), await Promise.all(from.map(real))),
    mentions: async (title, path) => (untouched(path) ? [] : client.mentions(title, nowAt(path))),
    version: async (rev, path) => (untouched(path) ? null : client.version(rev, await real(path))),
    addToBoard: async (board, notes, ...rest) => client.addToBoard(board, await Promise.all(notes.map(real)), ...rest),
  };

  const out: Record<string, unknown> = { kind: client.kind, label: client.label, kept: client.kept };
  const methods = client as unknown as Record<string, ((...args: unknown[]) => unknown) | undefined>;
  for (const [name, rule] of Object.entries(RULES) as [MethodName, Rule][]) {
    if (!methods[name]) continue;
    // Looked up at each call, so a method swapped on the client later is the one used.
    const method = (...args: unknown[]) => methods[name]!.apply(client, args);
    if (rule === "own") out[name] = own[name as Own];
    else if (rule === "pass") out[name] = method;
    else if (rule === "make") out[name] = async (path: string, ...rest: unknown[]) => method(await real(path), ...rest);
    else out[name] = async (path: string, ...rest: unknown[]) => (untouched(path) ? rule.empty() : method(isDraft(path) ? await real(path) : path, ...rest));
  }
  // The rest never names a draft, so it passes through as it is: the calls of
  // `Passed`, and what a client adds beyond VaultClient (the browser preview's
  // stand-ins for agent sessions: agentCreate, brainstorm, saveChat).
  for (let proto: object | null = client; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === "constructor" || name in out || name in RULES) continue;
      if (typeof Object.getOwnPropertyDescriptor(proto, name)?.value !== "function") continue;
      out[name] = (...args: unknown[]) => methods[name]!.apply(client, args);
    }
  }
  return out as unknown as VaultClient;
}
