// The vault as the frontend sees it: the shapes kasten-core's ops return
// (serde, camelCase) and the client every view talks to. The shapes live in
// the `*-types.ts` files beside this one and are re-exported from here.

import type { AgentModeOps } from "./agent-mode-types";
import type { AgentsNowOps } from "./agents-now-types";
import type { AutomationOps } from "./automation-types";
import type { BatchOps } from "./batch-types";
import type { TaskOps } from "./task-types";
import type { TagChangeOps } from "./tag-change-types";
import type { AgentMark, ChangedFile, Digest, Proposal, ProposalPart, SessionInfo, SettledPart, Undone } from "./agent-types";
import type { AnnotationOps } from "./annotation-types";
import type { AssetOps } from "./asset-types";
import type { BoardAdded, BoardApplied, BoardChange, BoardInfo, BoardMoved, BoardTemplate, BoardView } from "./board-types";
import type { BundleOps } from "./bundle-types";
import type { CollectionOps } from "./collection-types";
import type { BrandKitFile, BrandKitSaved, DeckFile, DeckInfo, DeckMoved, DeckSaved, DecksSaved, DeckVoice, LibraryLayout, LibraryLayoutFile, LibraryLayoutSaved, MathMacros, MathMacrosSaved, SaveDecksRequest, SlideQuery, SlidesFound } from "./deck-types";
import type { AnimationOps } from "./animation-types";
import type { DiagramOps } from "./diagram-types";
import type { GraphOps } from "./graph-types";
import type { Happened, HappenedAsk } from "./happened-types";
import type { HealthOps } from "./health-types";
import type { DeskOps } from "./desk-types";
import type { RescueOps } from "./rescue-types";
import type { SearchOps } from "./search-types";
import type { JournalOps } from "./journal-types";
import type { HiddenOps } from "./hidden-types";
import type { ImportOps } from "./import-types";
import type { MoveOps } from "./move-types";
import type {
  Backlink,
  DayMention,
  Hit,
  ThingHit,
  MetaField,
  NewNote,
  NoteFile,
  NoteMeta,
  Placed,
  ProjectContents,
  RelatedNote,
  Renamed,
  Saved,
  TaskRow,
  Trashed,
} from "./note-types";
import type { PlanOps } from "./plan-types";
import type { ProjectOps } from "./project-types";
import type { ReferenceOps } from "./reference-types";
import type { ReplaceOps } from "./replace-types";
import type { Revision, RevisionOps } from "./revision-types";
import type { SourceOps } from "./source-types";
import type { BackupStatus, CommitInfo, Emptied, ProjectBack, VaultConfig, VaultRestore, VaultStatus, VerifyReport } from "./status-types";
import type { AddedKit, FormulaFill, FormulaIssue, KitInfo, NoteStats, PropDef, TagSchema, TagView } from "./tag-types";

// Notes: see note-types.ts.
export type { Backlink, DayMention, Hit, MetaField, NewNote, NoteFile, NoteKind, NoteMeta, Placed, ProjectContents, RelatedNote, Renamed, Saved, TaskRow, ThingHit, ThingPlace, Trashed } from "./note-types";

// History, backup, settings and the check: see status-types.ts.
export type { BackupFileStatus, BackupState, BackupStatus, CommitInfo, Emptied, Problem, ProjectBack, VaultConfig, VaultRestore, VaultStatus, VerifyReport } from "./status-types";

// Tags, their schemas and views, starter kits: see tag-types.ts.
export type { AddedKit, ChartInterval, ChartKind, ChartMeasure, FormulaFill, FormulaIssue, KitInfo, NoteStats, PropDef, TagSchema, TagView, TagViewKind, ViewFilter } from "./tag-types";

// Sources and highlights: see source-types.ts.
export type { FetchedSource, Highlight, HighlightColor, HighlightEdit, NewHighlight, PdfRect, SourceChapter, SourceHighlights, SourceInfo, SourceNotes, SourceOps, SourceRenamed } from "./source-types";
export type { ImportConflict, ImportConflictKind, ImportKind, ImportOps, ImportOptions, ImportProgress, ImportSummary, Imported } from "./import-types";

// Find and replace across a page and its sub-pages: see replace-types.ts.
export type { Expected, FindSpec, MatchSample, NoteMatches, ReplaceOps, ReplaceRequest, Replaced, ReplaceScope, WideReplace } from "./replace-types";
export { REPLACE_LIMITS, replaceWasStale } from "./replace-types";

// The link graph: see graph-types.ts.
export type { GraphEdge, GraphKind, GraphNode, GraphOps, GraphScope, VaultGraph } from "./graph-types";

export type { Happened, HappenedAgent, HappenedAsk, HappenedBy, HappenedPage, HappenedProject, HappenedTodo } from "./happened-types";
// Agents' proposals, sessions and marks: see agent-types.ts. How much they may
// do and where the vault can be put back to: see agent-mode-types.ts.
export type { AgentMark, AgentOp, ChangedFile, Digest, DigestSession, Proposal, ProposalPart, SessionInfo, SettledPart, Undone } from "./agent-types";
export type { AgentMode, AgentModeOps, AgentPolicy, AgentPolicyView, Checkpoint } from "./agent-mode-types";
export type { AgentAccess, AgentNow, AgentsNow, AgentsNowOps, ServerTest, UndonePage } from "./agents-now-types";
export { AGENT_MODES } from "./agent-mode-types";

// Renaming a property, an option or a tag everywhere: see tag-change-types.ts.
export type { PropertyChange, PropertyEffect, PropertyReport, TagChangeOps, TagRename } from "./tag-change-types";
// What is hidden from AI: see hidden-types.ts.
export type { HiddenFromAi, HiddenOps } from "./hidden-types";

// A batch the person runs, as one commit and one Undo: see batch-types.ts.
export type { BatchAnswer, BatchChange, BatchOps, BatchRef, BatchRun, PageBlock, PageBlocks } from "./batch-types";
export { BATCH_LIMITS } from "./batch-types";
export type { BlockLines, MergedNotes, MovedBlocks, MoveOps, MoveTo } from "./move-types";
// Many to-dos changed as one: see task-types.ts.
export type { PageChange, TaskOps, TasksChanged, TodoChange } from "./task-types";
export type { JournalOps, ProjectJournalRef } from "./journal-types";

// Slide decks: see deck-types.ts.
export type { BrandKitFile, BrandKitSaved, DeckEdit, DeckFile, DeckHits, DeckInfo, DeckMoved, DeckSaved, DecksSaved, DeckVoice, LibraryLayout, LibraryLayoutFile, LibraryLayoutSaved, MathMacros, MathMacrosSaved, SaveDecksRequest, SlideCopy, SlideHas, SlideHit, SlideQuery, SlidesFound, TextRange } from "./deck-types";
export { saveDecksWasStale } from "./deck-types";

// Diagrams (a `.drawio` source and its `.drawio.svg` picture): see diagram-types.ts.
export type { DiagramFile, DiagramInfo, DiagramMoved, DiagramOps, DiagramPreview, DiagramSaved } from "./diagram-types";

// Animations (a picture with a program in it): see animation-types.ts.
export type { AnimationDoc, AnimationInfo, AnimationOps, NewAnimation } from "./animation-types";

// The gallery's pictures: see asset-types.ts.
export type { AddedAsset, AssetEdit, AssetInfo, AssetOps, AssetSourceName, AssetUsage, ClipRect, DeckUse, NewAsset, PdfClip, SlideUse, TableFile, UsePlace } from "./asset-types";

// Whiteboards: see board-types.ts.
export type { BoardAdded, BoardApplied, BoardChange, BoardDrawing, BoardEdge, BoardEnd, BoardInfo, BoardMoved, BoardNode, BoardSide, BoardSource, BoardTemplate, BoardView, LineStyle, MadeNote, RawItems, ShapeKind, SourceBranch } from "./board-types";

// Projects, saved collections, annotations, references, bundles, the health
// report and the vault's revision: see project-, collection-, annotation-,
// reference-, bundle-, health- and revision-types.ts.
export type { AppliedSetup, NextAction, ProjectHealth, ProjectOps, ProjectStateChange, ProjectStatus, ProjectSummary, SavedSetup, SetupGone, SetupInfo, SetupPage, SetupPlan, SetupSource, SetupTarget, StandingInput, StandingSaved, TaskCounts } from "./project-types";
export type { CollectionOps } from "./collection-types";
export type { AnnotationOps, CommentAnchor, CommentResolved, NewComment, NewTextHighlight, PageComment, PageHighlights, TextAnchor, TextHighlight, TextHighlightColor, TextHighlightEdit } from "./annotation-types";
export type { Adopted, BibEntry, BibFile, Bibliography, CitingDeck, CitingPage, Duplicate, EntryRef, KeyHints, KeyRenamePlan, KeyRenamed, KeyUses, MatchKind, NewReference, PlannedDeck, PlannedPage, ReferenceMatch, ReferenceOps, ReferenceSaved, SkippedKey } from "./reference-types";
export { ENTRY_TYPES, FIELD_ORDER, MANAGED_BIB } from "./reference-types";
export type { BundleExported, BundleFile, BundleFileKind, BundleOps, BundlePlan, BundleProject } from "./bundle-types";
export { BUNDLE_MANIFEST } from "./bundle-types";
export type { FindRequest, Found, FoundNotes, OldText, OldTextState, Passage, SearchOps, Span } from "./search-types";
export type { ActivityFacts, Health, HealthCounts, HealthOps, LastCheck, MeaningHealth } from "./health-types";
export type { AutomationOps } from "./automation-types";
export type { Revision, RevisionArea, RevisionOps } from "./revision-types";

/** What the core tells the window while it runs. */
export interface VaultEvents {
  /** Files changed outside Kasten (another app, an agent, a sync tool). */
  changed(paths: string[]): void;
  /** The clock committed edits or pushed a backup. */
  committed(): void;
  error(message: string): void;
  /** The vault's change counters moved (after any change, whoever made it). */
  revised?(revision: Revision): void;
  /** The watcher lost track of a burst of changes and the core read the vault again: every list may have changed. */
  rescanned?(): void;
}

/** Every vault operation the app uses. Each maps to one kasten-core op. */
/** A note after one of its to-dos was ticked or unticked. */
export interface TaskSet {
  note: NoteFile;
  /** The next one of a to-do that repeats, when ticking wrote it. */
  next: { line: number; due: string; at?: string | null } | null;
  /** Whether unticking took the next one back. */
  takenBack: boolean;
}

/** An AI action just kept, with the name it got. */
export interface SavedAiAction {
  path: string;
  title: string;
  commit: string | null;
}

export interface VaultClient
  extends SourceOps,
    ImportOps,
    AssetOps,
    ReplaceOps,
    GraphOps,
    DiagramOps,
    AnimationOps,
    ProjectOps,
    CollectionOps,
    AnnotationOps,
    ReferenceOps,
    BundleOps,
    HealthOps,
    AutomationOps,
    RescueOps,
    DeskOps,
    AgentModeOps,
    HiddenOps,
    AgentsNowOps,
    BatchOps,
    TaskOps,
    PlanOps,
    TagChangeOps,
    JournalOps,
    MoveOps,
    RevisionOps,
    SearchOps {
  /** `vault` for a folder on disk through the core, `preview` in a plain browser. */
  readonly kind: "vault" | "preview";
  /** Where the notes live, for the status bar. */
  readonly label: string;
  /** Where a preview keeps its notes: this browser's storage, or memory
   * only, until the page reloads (`?samples=dev`, `?big=`). */
  readonly kept?: "browser" | "memory";
  list(): Promise<NoteMeta[]>;
  /** The notes at these paths that exist, in the order asked. */
  notesAt(paths: string[]): Promise<NoteMeta[]>;
  /** Starter templates the vault lacks, by name (shipped after it was made). */
  missingTemplates(): Promise<string[]>;
  /** Adds them in one commit, never touching the vault's own; their paths. */
  addStarterTemplates(): Promise<string[]>;
  /** The tour of the app as a page, made the first time it is asked for; its path. */
  addTour(): Promise<string>;
  read(path: string): Promise<NoteFile>;
  create(note: NewNote): Promise<NoteFile>;
  saveBody(path: string, body: string, baseHash: string): Promise<Saved>;
  /** Ticks or unticks the to-do on `line` of the body (from 0), if the note is still as `baseHash` says. One that repeats gets its next one in the same change, or loses it again. */
  setTask(path: string, line: number, done: boolean, baseHash: string): Promise<TaskSet>;
  /** The starter kits on offer. */
  kits(): Promise<KitInfo[]>;
  /** Adds a starter kit in one change that Undo takes back. */
  addKit(id: string): Promise<AddedKit>;
  /** Saves a page as a new template called `name`. */
  saveAsTemplate(path: string, name: string): Promise<NoteFile>;
  /** The page header's keys, and a page's own layout (`font`, `width`, `text`). */
  setMeta(path: string, key: MetaField, value: string | null, baseHash?: string): Promise<NoteFile>;
  /** New title; the file follows it and every link to the note is updated. With `baseHash` (the page as it was last read), nothing is renamed when the file has changed since. */
  rename(path: string, title: string, baseHash?: string): Promise<Renamed>;
  /** Moves a note and its sub-pages into a project folder, or with null to the library. */
  move(path: string, project: string | null): Promise<Placed>;
  /** Moves a note back into the inbox, as Undo of filing it asks. */
  moveToInbox(path: string): Promise<Placed>;
  /** Puts the page at `path` inside the page at `parent`, moving it to that
   * page's project or the library; with null, makes it a page of its own. */
  nest(path: string, parent: string | null): Promise<Placed>;
  /** Stores the order the page at `parent` shows its sub-pages in (their ids,
   * first to last); sub-pages left out follow alphabetically. */
  reorderChildren(parent: string, ids: string[]): Promise<NoteFile>;
  /** Makes a card a page or a page a card, filed where that kind lives. */
  convert(path: string, kind: "card" | "page"): Promise<Placed>;
  /** Makes a page of the library a project of its own, with its sub-pages in it. Refused when it stays a page: then nothing has changed. */
  pageToProject(path: string): Promise<Placed>;
  /** Copies a page beside itself as "<title> (copy)" with a new id. */
  duplicate(path: string): Promise<NoteFile>;
  /** Moves a note, board, deck or diagram to the trash, a project's page
   * with everything in the project's folder; resolves to where it went. */
  trash(path: string): Promise<string>;
  /** What goes to the trash with the project whose page is at `path`. */
  projectContents(path: string): Promise<ProjectContents>;
  /** The vault's day, or with `project` that project's day (made if new). */
  journal(date: string, project?: string | null): Promise<NoteFile>;
  applyTemplate(path: string, template: string, date: string): Promise<NoteFile>;
  search(query: string, limit?: number): Promise<Hit[]>;
  /** The things on boards and in diagrams whose words match, best first. */
  searchThings(query: string, limit?: number): Promise<ThingHit[]>;
  /** Notes whose links go to the note at `path`, or to a file that is no note, such as the database `tags/x.yaml`. */
  backlinks(path: string): Promise<Backlink[]>;
  listTrash(): Promise<Trashed[]>;
  /** The text of something in the trash, to look at before restoring it. */
  readTrashed(trashed: string): Promise<string>;
  /** Empties the trash into history (desktop only: the preview keeps none). */
  emptyTrash?(): Promise<Emptied>;
  /** Puts a trashed note back. */
  restore(trashed: string): Promise<NoteFile>;
  /** Puts a trashed board back; resolves to where it went. */
  restoreBoard(trashed: string): Promise<string>;
  /** Puts a trashed deck back; resolves to where it went. */
  restoreDeck(trashed: string): Promise<string>;
  /** A quick note as a card, in the inbox or in `project`'s cards (its
   * folder under `projects/`); its first line is its title. */
  capture(markdown: string, tags: string[], project?: string | null): Promise<NoteFile>;
  /** Notes naming `title` without linking it. */
  mentions(title: string, path: string): Promise<Backlink[]>;
  /** Notes that link each day from `from` to `to`, outside to-dos: the calendar's mentions. */
  dayMentions(from: string, to: string): Promise<DayMention[]>;
  /** Notes about the same things as the note at `path`, linked or not, the most alike first. */
  related(path: string, limit?: number): Promise<RelatedNote[]>;
  tasks(): Promise<TaskRow[]>;
  /** A note and its to-dos as its file has them now, in the words `tasks` shows. */
  noteTasks(path: string): Promise<{ note: NoteFile; tasks: TaskRow[] }>;
  /** Commits newest first; with a path, those that changed that note. */
  history(path: string | null, limit?: number): Promise<CommitInfo[]>;
  /** A note's text at a commit. */
  version(rev: string, path: string): Promise<string | null>;
  restoreVersion(path: string, rev: string): Promise<NoteFile>;
  /** Names the file as it stands (a deck's "Before the committee"), or as it was at `rev`: a new entry in its history that changes nothing in it. Returns the entry's id. */
  nameVersion(path: string, label: string, rev?: string): Promise<string>;
  /** The versions of the file that were given a name, newest first, however long ago. Left out in the browser preview, which keeps no history. */
  namedVersions?(path: string): Promise<CommitInfo[]>;
  /** Puts every file back as it was at `rev`, as one commit; files made
   * since go to the trash. Undo takes it back with `undoCommit`. */
  restoreVault(rev: string): Promise<VaultRestore>;
  /** What taking one project back to how it was at `until` (ms) would change. */
  projectBack(project: string, until: number): Promise<ProjectBack>;
  /** Takes one project back to how it was then, as one commit; the rest of the vault stays. Undo takes it back with `undoCommit`. */
  restoreProjectTo(project: string, until: number): Promise<VaultRestore>;
  /** Commits the typing done so far (on leaving a page). */
  commitEdits(): Promise<string | null>;
  status(): Promise<VaultStatus>;
  startHistory(): Promise<void>;
  pushNow(): Promise<BackupStatus>;
  getConfig(): Promise<VaultConfig>;
  setConfig(config: VaultConfig): Promise<void>;
  verify(): Promise<VerifyReport>;
  noteStats(): Promise<NoteStats[]>;
  tagSchemas(): Promise<TagSchema[]>;
  /** Replaces a tag's views in its YAML, keeping the rest of the file. */
  setTagViews(tag: string, views: TagView[]): Promise<TagSchema>;
  /** Replaces a tag's properties in its YAML the same way. */
  setTagProperties(tag: string, properties: PropDef[]): Promise<TagSchema>;
  /** The calculated cells of a tag's rows as of `today` (YYYY-MM-DD, this window's day). */
  tagFormulas(tag: string, today: string): Promise<FormulaFill>;
  /** What is wrong with one formula as typed, or null; `properties` are the tag's, as being edited. */
  checkFormula(formula: string, key: string, properties: PropDef[]): Promise<FormulaIssue | null>;
  /** Sets properties (null removes one), checked against the tags' schemas. */
  updateProps(path: string, props: Record<string, unknown>): Promise<NoteFile>;
  setTags(path: string, add: string[], remove: string[]): Promise<NoteFile>;
  replaceSection(path: string, heading: string, markdown: string): Promise<NoteFile>;
  /** Names the block on `line` (from 0) of the page's body, unless it has a name, so that `[[Page#^name]]` goes to it. `base` is the
   * hash of the version the lines were counted in: a page that changed since is refused and nothing is written. */
  nameBlock(path: string, base: string, line: number): Promise<{ name: string; note: NoteFile }>;
  /** Adds Markdown at the end of the note, or of the section under `heading`. */
  append(path: string, markdown: string, heading?: string | null): Promise<NoteFile>;
  /** Keeps a pasted or dropped file in `assets/`; resolves to its vault
   * path. The same bytes again reuse the file already there. */
  saveAsset(name: string, bytes: Uint8Array): Promise<string>;
  /** The bytes of a picture kept in `assets/`, by its vault path (a slide's picture, packed into an export). */
  readAsset(path: string): Promise<Uint8Array>;
  /** Hands a finished file (an exported deck) to the person. The desktop app saves it in their Downloads folder under a free name, never over another file, and resolves to the path it went to; the browser preview downloads it and resolves to the name. */
  saveDownload(name: string, bytes: Uint8Array, type: string): Promise<string>;
  boards(): Promise<BoardInfo[]>;
  board(path: string): Promise<BoardView>;
  createBoard(title: string, project: string | null): Promise<string>;
  /** New title: the file takes the name, and links, embeds and cards that named it follow. */
  renameBoard(path: string, title: string): Promise<BoardMoved>;
  /** Moves a board into a project folder, or with null to the library. */
  moveBoard(path: string, project: string | null): Promise<BoardMoved>;
  /** Copies a board beside itself; resolves to the copy's path. */
  duplicateBoard(path: string): Promise<string>;
  /** The templates a new board can start from: the app's, then the person's own. */
  boardTemplates(): Promise<BoardTemplate[]>;
  /** `createBoard`, starting from a template's id. */
  createBoardFrom(title: string, project: string | null, template: string): Promise<string>;
  /** Keeps a board as a template in `templates/boards/`; resolves to its path. */
  saveBoardTemplate(path: string, title: string): Promise<string>;
  /** `layout`: grid or cluster_by_tag; `positions` places each note instead. */
  addToBoard(board: string, notes: string[], layout?: "grid" | "cluster_by_tag", positions?: [number, number][]): Promise<BoardAdded>;
  addSticky(board: string, text: string, at?: [number, number]): Promise<string>;
  /** Nodes by id, file path or title. */
  connect(board: string, from: string, to: string, label?: string): Promise<string>;
  group(board: string, nodes: string[], label: string): Promise<string>;
  /** A person's edits on a board, applied whole or not at all. */
  boardApply(board: string, changes: BoardChange[]): Promise<BoardApplied>;
  /** The boards with a card for this note. */
  boardsWith(path: string): Promise<BoardInfo[]>;
  /** Every slide deck, by title. */
  decks(): Promise<DeckInfo[]>;
  /** A deck's text with the hash a save brings back. */
  deck(path: string): Promise<DeckFile>;
  /** The slides that hold the words of `ask` and have what it asks for, by deck, the best first. While `waiting` is not 0 some decks are not read yet: ask again. */
  searchSlides(ask: SlideQuery): Promise<SlidesFound>;
  /** The bibliography the citations of decks are looked up in: the text of every `.bib` file in the vault, one after another. Empty when there are none. */
  references(): Promise<string>;
  /** Creates a deck holding `text` (the Slides engine makes it) in the project or the library; resolves to its path. */
  /** `copyScriptsFrom`: the deck this one is a duplicate of, whose saved scripts are copied beside the new one. */
  createDeck(title: string, project: string | null, text: string, copyScriptsFrom?: string): Promise<string>;
  /** Saves a deck if the file is still the one read (`baseHash`); if it changed, the text goes to a copy beside it. */
  /** Moves the deck into a project folder, or with null to the library: the same file with its scripts and its versions, and the links to it follow. */
  moveDeck(path: string, project: string | null): Promise<DeckMoved>;
  saveDeck(path: string, text: string, baseHash: string): Promise<DeckSaved>;
  /** Saves several decks together, all or none, as one change that `undoCommit` takes back whole. Every deck must be as it was when its new text was worked out (`baseHash`), or nothing is written. Save open decks first. */
  saveDecks(request: SaveDecksRequest): Promise<DecksSaved>;
  /** The slide templates kept in the vault (`templates/slides/`), by title. They are decks to read and save like any (`deck`, `saveDeck`, `trash`), and are not among `decks()`. */
  deckTemplates(): Promise<DeckInfo[]>;
  /** Saves a deck's look as a template (the Slides engine makes `text`); resolves to its path. Only a person does this: an assistant cannot write a template. */
  createDeckTemplate(title: string, text: string): Promise<string>;
  /** The layouts kept for every deck (`templates/layouts/`), by name. Left out in the browser preview, which keeps none. */
  layoutLibrary?(): Promise<LibraryLayout[]>;
  /** One library layout as its file holds it. */
  libraryLayout?(path: string): Promise<LibraryLayoutFile>;
  /** Keeps a layout in the library (the Slides editor writes `text`); the file with the same id is replaced. */
  saveLibraryLayout?(text: string): Promise<LibraryLayoutSaved>;
  /** Takes a layout out of the library by moving its file to the trash; resolves to where it went. */
  removeLibraryLayout?(path: string): Promise<string>;
  /** The brand kit decks of `project` start from: the project's own, else the vault's; null when there is none. Left out in the browser preview. */
  brandKit?(project: string | null): Promise<BrandKitFile | null>;
  /** Keeps a brand kit (the Slides editor writes `text`) for `project`, or for the vault when null. */
  saveBrandKit?(project: string | null, text: string): Promise<BrandKitSaved>;
  /** The person's own maths commands, which pages, slides and LaTeX documents share. */
  mathMacros?(): Promise<MathMacros>;
  /** What was said on the slides of the deck with this id, and the sound of one slide. */
  voice?(deck: string): Promise<DeckVoice>;
  voiceSound?(deck: string, slide: string): Promise<Uint8Array>;
  /** Keeps a sound for a slide in place of the one it had. `kind` is the ending of its file. */
  saveVoice?(said: { deck: string; slide: string; kind: string; ms: number; clicks: number[] }, sound: Uint8Array): Promise<DeckVoice>;
  removeVoice?(deck: string, slide: string): Promise<DeckVoice>;
  /** Keeps `instruction` as an AI action of the vault, a new file; each of `fields` stands in it as `{{name}}`. */
  saveAiAction?(title: string, instruction: string, fields: string[]): Promise<SavedAiAction>;
  /** Keeps `text` as the maths commands, written against the file with `baseHash`. */
  saveMathMacros?(baseHash: string, text: string): Promise<MathMacrosSaved>;
  proposals(): Promise<Proposal[]>;
  acceptProposal(id: string): Promise<unknown>;
  /** Accepts a change to a page's text with only the hunks the person kept: `body` is the text they put together. Merged with edits made since, and refused where those overlap. */
  acceptProposalHunks(id: string, body: string): Promise<unknown>;
  /** Decides some of a proposed text change: writes what was kept, and leaves the rest waiting against the page as it then is. Merged and refused as `acceptProposalHunks` is. */
  settleProposalPart(id: string, part: ProposalPart): Promise<SettledPart>;
  rejectProposal(id: string): Promise<void>;
  sessions(limit?: number): Promise<SessionInfo[]>;
  /** What agents did since `since` (milliseconds since the Unix epoch), session by session; your own edits are not in it. */
  activityDigest(since: number): Promise<Digest>;
  /** What happened between two days: pages written and changed, to-dos done, projects moved on and what agents did, from the vault's own history. Reads only. */
  happened(ask: HappenedAsk): Promise<Happened>;
  /** Takes a session back. With `chat` it is a chat's own session, and all that was done in that chat goes, whichever agent answered. */
  undoSession(session: string, chat?: boolean): Promise<Undone>;
  trustSession(session: string, minutes?: number): Promise<void>;
  /** The sessions trusted now, each with when that ends (milliseconds since the Unix epoch). */
  trustedSessions(): Promise<Record<string, number>>;
  /** The files a commit changed, before and after. */
  commitChanges(rev: string): Promise<ChangedFile[]>;
  /** The lines of a note an agent wrote that you have not edited or accepted. */
  agentMarks(path: string): Promise<AgentMark[]>;
  /** Keeps the agent's writing in a note as it stands, so its marks go. */
  acceptAgentMarks(path: string): Promise<void>;
  /** Which of these notes have agent marks, for badges on cards and rows. */
  agentMarked(paths: string[]): Promise<string[]>;
  /** Listens for the core's events; returns how to stop. */
  watch?(events: VaultEvents): () => void;
}
