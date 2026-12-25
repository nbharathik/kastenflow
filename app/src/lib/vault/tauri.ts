// The vault through Tauri commands, each a one-to-one wrapper over a
// kasten-core op (app/src-tauri/src/commands/notes.rs).

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { listenHere } from "../listen-here";
import { tauriAgentModes } from "./agent-mode-tauri";
import { tauriAgentsNow } from "./agents-now-tauri";
import { tauriAnnotations } from "./annotations-tauri";
import type { AddedAsset, AssetInfo, AssetUsage, TableFile } from "./asset-types";
import { tauriAutomations } from "./automations-tauri";
import { tauriBatch } from "./batch-tauri";
import { tauriTagChanges } from "./tag-change-tauri";
import { tauriBundles } from "./bundles-tauri";
import { PdfAddress, type ClipOutcome } from "./collection-types";
import { tauriCollections } from "./collections-tauri";
import { tauriAnimations } from "./animations-tauri";
import { tauriDiagrams } from "./diagrams-tauri";
import type { Happened } from "./happened-types";
import { tauriHealth } from "./health-tauri";
import { tauriRescue } from "./rescue-tauri";
import { tauriSearch } from "./search-tauri";
import { tauriJournals } from "./journal-tauri";
import { tauriMoves } from "./moves-tauri";
import { tauriPlans } from "./plans-tauri";
import { tauriProjects } from "./projects-tauri";
import { tauriReferences } from "./references-tauri";
import { tauriRevisions } from "./revisions-tauri";
import type {
  AddedKit,
  FormulaFill,
  FormulaIssue,
  KitInfo,
  AgentMark,
  Backlink,
  DayMention,
  BackupStatus,
  Emptied,
  ImportProgress,
  ImportSummary,
  Imported,
  BoardAdded,
  BoardApplied,
  BoardChange,
  BoardInfo,
  BoardMoved,
  BoardTemplate,
  BoardView,
  ChangedFile,
  CommitInfo,
  DeckFile,
  DeckInfo,
  DeckSaved,
  DeckMoved,
  DecksSaved,
  Digest,
  Highlight,
  Hit,
  ThingHit,
  LibraryLayout,
  BrandKitFile,
  BrandKitSaved,
  DeckVoice,
  MathMacros,
  MathMacrosSaved,
  LibraryLayoutFile,
  LibraryLayoutSaved,
  NewNote,
  NoteFile,
  NoteMatches,
  NoteMeta,
  Placed,
  NoteStats,
  ProjectContents,
  Proposal,
  RelatedNote,
  Renamed,
  Replaced,
  Revision,
  Saved,
  TaskSet,
  SessionInfo,
  SettledPart,
  SourceHighlights,
  SourceInfo,
  SourceNotes,
  SourceRenamed,
  FetchedSource,
  TagSchema,
  TaskRow,
  TasksChanged,
  Trashed,
  Undone,
  VaultClient,
  VaultConfig,
  VaultEvents,
  VaultRestore,
  SavedAiAction,
  VaultGraph,
  VaultStatus,
  VerifyReport,
} from "./types";

/** The runtime's events (app/src-tauri/src/runtime.rs). */
function watchVault(events: VaultEvents): () => void {
  const stops: Promise<UnlistenFn>[] = [
    listenHere<string[]>("vault-changed", (e) => events.changed(e.payload)),
    listenHere("vault-committed", () => events.committed()),
    listenHere<string>("vault-error", (e) => events.error(e.payload)),
    listenHere<Revision>("vault-revision", (e) => events.revised?.(e.payload)),
    listenHere("vault-rescanned", () => events.rescanned?.()),
  ];
  return () => stops.forEach((stop) => void stop.then((fn) => fn(), () => {}));
}

export function tauriVault(label: string): VaultClient {
  return {
    kind: "vault",
    label,
    list: () => invoke<NoteMeta[]>("list_notes"),
    notesAt: (paths) => invoke<NoteMeta[]>("notes_at", { paths }),
    missingTemplates: () => invoke<string[]>("missing_templates"),
    kits: () => invoke<KitInfo[]>("list_kits"),
    addKit: (id) => invoke<AddedKit>("add_kit", { id }),
    saveAsTemplate: (path, name) => invoke<NoteFile>("save_as_template", { path, name }),
    addStarterTemplates: () => invoke<string[]>("add_starter_templates"),
    addTour: () => invoke<string>("add_tour"),
    read: (path) => invoke<NoteFile>("read_note", { path }),
    create: ({ tags, props, body, ...note }: NewNote) => invoke<NoteFile>("create_note", { new: note, body: body ?? null, tags: tags ?? [], props: props ?? {} }),
    setTask: (path, line, done, baseHash) => invoke<TaskSet>("set_note_task", { path, line, done, baseHash }),
    changeTasks: (todos, pages) => invoke<TasksChanged>("change_tasks", { todos, pages }),
    saveBody: (path, body, baseHash) => invoke<Saved>("save_note_body", { path, body, baseHash }),
    setMeta: (path, key, value, baseHash) => invoke<NoteFile>("set_note_meta", { path, key, value, baseHash: baseHash ?? null }),
    rename: (path, title, baseHash) => invoke<Renamed>("rename_note", { path, title, baseHash: baseHash ?? null }),
    move: (path, project) => invoke<Placed>("move_note", { path, project }),
    moveToInbox: (path) => invoke<Placed>("move_to_inbox", { path }),
    nest: (path, parent) => invoke<Placed>("nest_note", { path, parent }),
    reorderChildren: (parent, ids) => invoke<NoteFile>("reorder_children", { parent, ids }),
    convert: (path, kind) => invoke<Placed>("convert_note", { path, kind }),
    duplicate: (path) => invoke<NoteFile>("duplicate_note", { path }),
    trash: (path) => invoke<string>("trash_note", { path }),
    projectContents: (path) => invoke<ProjectContents>("project_contents", { path }),
    journal: (date, project) => invoke<NoteFile>("journal_day", project ? { date, project } : { date }),
    applyTemplate: (path, template, date) => invoke<NoteFile>("apply_template", { path, template, date }),
    search: (query, limit) => invoke<Hit[]>("search_notes", { query, limit }),
    searchThings: (query, limit) => invoke<ThingHit[]>("search_things", { query, limit }),
    backlinks: (path) => invoke<Backlink[]>("note_backlinks", { path }),
    listTrash: () => invoke<Trashed[]>("list_trash"),
    readTrashed: (trashed) => invoke<string>("read_trashed", { trashed }),
    emptyTrash: () => invoke<Emptied>("empty_trash"),
    restore: (trashed) => invoke<NoteFile>("restore_note", { trashed }),
    restoreBoard: (trashed) => invoke<string>("restore_board", { trashed }),
    restoreDeck: (trashed) => invoke<string>("restore_deck", { trashed }),
    capture: (markdown, tags, project) => invoke<NoteFile>("capture_note", { markdown, tags, project: project ?? null }),
    mentions: (title, path) => invoke<Backlink[]>("note_mentions", { title, path }),
    dayMentions: (from, to) => invoke<DayMention[]>("day_mentions", { from, to }),
    related: (path, limit) => invoke<RelatedNote[]>("related_notes", { path, limit }),
    tasks: () => invoke<TaskRow[]>("list_tasks"),
    noteTasks: (path) => invoke<{ note: NoteFile; tasks: TaskRow[] }>("note_tasks", { path }),
    history: (path, limit) => invoke<CommitInfo[]>("note_history", { path, limit }),
    version: (rev, path) => invoke<string | null>("note_version", { rev, path }),
    restoreVersion: (path, rev) => invoke<NoteFile>("restore_version", { path, rev }),
    nameVersion: (path, label, rev) => invoke<string>("name_version", { path, label, rev: rev ?? null }),
    restoreVault: (rev) => invoke<VaultRestore>("restore_vault", { rev }),
    commitEdits: () => invoke<string | null>("commit_edits"),
    status: () => invoke<VaultStatus>("vault_status"),
    startHistory: () => invoke<void>("start_history"),
    pushNow: () => invoke<BackupStatus>("push_now"),
    getConfig: () => invoke<VaultConfig>("get_config"),
    setConfig: (config) => invoke<void>("set_config", { config }),
    verify: () => invoke<VerifyReport>("verify_vault"),
    noteStats: () => invoke<NoteStats[]>("note_stats"),
    tagSchemas: () => invoke<TagSchema[]>("tag_schemas"),
    setTagViews: (tag, views) => invoke<TagSchema>("set_tag_views", { tag, views }),
    setTagProperties: (tag, properties) => invoke<TagSchema>("set_tag_properties", { tag, properties }),
    tagFormulas: (tag, today) => invoke<FormulaFill>("tag_formulas", { tag, today }),
    checkFormula: (formula, key, properties) =>
      invoke<FormulaIssue | null>("check_formula", { formula, key, properties: properties.map((p) => ({ key: p.key, type: p.type })) }),
    // The bytes go as the request's body; header values are ASCII, hence the escaping.
    saveAsset: (name, bytes) => invoke<string>("save_asset", bytes, { headers: { "x-name": encodeURIComponent(name) } }),
    saveDownload: (name, bytes) => invoke<string>("save_download", bytes, { headers: { "x-name": encodeURIComponent(name) } }),
    readAsset: async (path) => new Uint8Array(await invoke<ArrayBuffer>("read_asset", { path })),
    addAsset: (name, bytes, meta) => invoke<AddedAsset>("add_asset", bytes, { headers: { "x-name": encodeURIComponent(name), ...(meta ? { "x-meta": encodeURIComponent(JSON.stringify(meta)) } : {}) } }),
    assets: () => invoke<AssetInfo[]>("list_assets"),
    assetTables: () => invoke<TableFile[]>("asset_tables"),
    assetTable: (path) => invoke<string>("asset_table", { path }),
    asset: (path) => invoke<AssetInfo>("asset_info", { path }),
    setAssetMeta: (path, edit) => invoke<AssetInfo>("set_asset_meta", { path, edit }),
    // An empty answer means the picture has no thumbnail (a vector picture): the caller shows the original.
    assetThumb: async (path, size) => {
      const bytes = new Uint8Array(await invoke<ArrayBuffer>("asset_thumb", { path, size }));
      return bytes.length > 0 ? bytes : undefined;
    },
    assetUsage: (path) => invoke<AssetUsage>("asset_usage", { path }),
    assetsUsage: () => invoke<Record<string, AssetUsage>>("assets_usage"),
    importSource: (name, bytes) => invoke<string>("import_source", bytes, { headers: { "x-name": encodeURIComponent(name) } }),
    readSource: async (path) => new Uint8Array(await invoke<ArrayBuffer>("read_source", { path })),
    sources: () => invoke<SourceInfo[]>("list_sources"),
    highlights: (source) => invoke<Highlight[]>("source_highlights", { source }),
    allHighlights: () => invoke<SourceHighlights[]>("all_highlights"),
    addHighlight: (source, highlight) => invoke<Highlight>("add_highlight", { source, highlight }),
    editHighlight: (source, id, edit) => invoke<Highlight>("edit_highlight", { source, id, edit }),
    removeHighlight: (source, id) => invoke<void>("remove_highlight", { source, id }),
    addHighlights: (source, highlights, linked) => invoke<Highlight[]>("add_highlights", { source, highlights, linked }),
    putBackHighlights: (source, highlights) => invoke<void>("put_back_highlights", { source, highlights }),
    rereadHighlights: (source, texts) => invoke<Highlight[]>("reread_highlights", { source, texts }),
    renameSource: (source, title) => invoke<SourceRenamed>("rename_source", { source, title }),
    trashSource: (source) => invoke<string>("trash_source", { source }),
    restoreSource: (trashed) => invoke<string>("restore_source", { trashed }),
    sourceNotes: (source, chapters, date) => invoke<SourceNotes>("source_notes", { source, chapters, date }),
    fetchSource: (url, title) => invoke<FetchedSource>("fetch_source", { url, title: title ?? null }),
    fetchPicture: (url) => invoke<AddedAsset>("fetch_picture", { url }),
    highlightCard: (source, id, date) => invoke<NoteFile>("highlight_card", { source, id, date }),
    updateProps: (path, props) => invoke<NoteFile>("update_props", { path, props }),
    setTags: (path, add, remove) => invoke<NoteFile>("set_tags", { path, add, remove }),
    replaceSection: (path, heading, markdown) => invoke<NoteFile>("replace_section", { path, heading, markdown }),
    nameBlock: (path, base, line) => invoke<{ name: string; note: NoteFile }>("name_block", { path, base, line }),
    append: (path, markdown, heading) => invoke<NoteFile>("append_note", { path, markdown, heading: heading ?? null }),
    boards: () => invoke<BoardInfo[]>("list_boards"),
    board: (path) => invoke<BoardView>("read_board", { path }),
    renameBoard: (path, title) => invoke<BoardMoved>("rename_board", { path, title }),
    moveBoard: (path, project) => invoke<BoardMoved>("move_board", { path, project }),
    duplicateBoard: (path) => invoke<string>("duplicate_board", { path }),
    boardTemplates: () => invoke<BoardTemplate[]>("board_templates"),
    createBoardFrom: (title, project, template) => invoke<string>("create_board_from", { title, project, template }),
    saveBoardTemplate: (path, title) => invoke<string>("save_board_template", { path, title }),
    createBoard: (title, project) => invoke<string>("create_board", { title, project }),
    addToBoard: (board, notes, layout, positions) => invoke<BoardAdded>("add_to_board", { board, notes, layout, positions }),
    addSticky: (board, text, at) => invoke<string>("add_sticky", { board, text, at }),
    connect: (board, from, to, label) => invoke<string>("connect_nodes", { board, from, to, label }),
    group: (board, nodes, label) => invoke<string>("group_nodes", { board, nodes, label }),
    boardApply: (board, changes) => invoke<BoardApplied>("board_apply", { board, changes: changes.map(wholePixels) }),
    boardsWith: (path) => invoke<BoardInfo[]>("boards_with", { path }),
    decks: () => invoke<DeckInfo[]>("list_decks"),
    deck: (path) => invoke<DeckFile>("read_deck", { path }),
    references: () => invoke<string>("references"),
    createDeck: (title, project, text, copyScriptsFrom) => invoke<string>("create_deck", { title, project, text, copyScriptsFrom: copyScriptsFrom ?? null }),
    moveDeck: (path, project) => invoke<DeckMoved>("move_deck", { path, project }),
    saveDeck: (path, text, baseHash) => invoke<DeckSaved>("save_deck", { path, text, baseHash }),
    saveDecks: (request) => invoke<DecksSaved>("save_decks", { request }),
    deckTemplates: () => invoke<DeckInfo[]>("list_deck_templates"),
    createDeckTemplate: (title, text) => invoke<string>("create_deck_template", { title, text }),
    layoutLibrary: () => invoke<LibraryLayout[]>("list_layout_library"),
    libraryLayout: (path) => invoke<LibraryLayoutFile>("read_library_layout", { path }),
    saveLibraryLayout: (text) => invoke<LibraryLayoutSaved>("save_library_layout", { text }),
    removeLibraryLayout: (path) => invoke<string>("remove_library_layout", { path }),
    brandKit: (project) => invoke<BrandKitFile | null>("read_brand_kit", { project }),
    saveBrandKit: (project, text) => invoke<BrandKitSaved>("save_brand_kit", { project, text }),
    voice: (deck) => invoke<DeckVoice>("voice", { deck }),
    voiceSound: async (deck, slide) => new Uint8Array(await invoke<ArrayBuffer>("voice_sound", { deck, slide })),
    saveVoice: (said, sound) => invoke<DeckVoice>("save_voice", sound, { headers: { "x-voice": encodeURIComponent(JSON.stringify(said)) } }),
    removeVoice: (deck, slide) => invoke<DeckVoice>("remove_voice", { deck, slide }),
    saveAiAction: (title, instruction, fields) => invoke<SavedAiAction>("save_ai_action", { title, instruction, fields }),
    mathMacros: () => invoke<MathMacros>("math_macros"),
    saveMathMacros: (baseHash, text) => invoke<MathMacrosSaved>("save_math_macros", { baseHash, text }),
    proposals: () => invoke<Proposal[]>("list_proposals"),
    acceptProposal: (id) => invoke<unknown>("accept_proposal", { id }),
    acceptProposalHunks: (id, body) => invoke<unknown>("accept_proposal_hunks", { id, body }),
    settleProposalPart: (id, part) => invoke<SettledPart>("settle_proposal_part", { id, part }),
    rejectProposal: (id) => invoke<void>("reject_proposal", { id }),
    sessions: (limit) => invoke<SessionInfo[]>("list_sessions", { limit }),
    activityDigest: (since) => invoke<Digest>("activity_digest", { since }),
    happened: (ask) => invoke<Happened>("happened", { since: ask.since, to: ask.to ?? null, project: ask.project ?? null }),
    undoSession: (session, chat) => invoke<Undone>("undo_session", chat ? { session, chat } : { session }),
    planImport: (source, options) => invoke<ImportSummary>("plan_import", { source, options }),
    importNotes: (source, options) => invoke<Imported>("import_notes", { source, options }),
    cancelImport: () => invoke("cancel_import"),
    onImportProgress: (heard) => {
      const stop = listen<ImportProgress>("import-progress", (e) => heard(e.payload));
      return () => void stop.then((fn) => fn(), () => {});
    },
    undoCommit: (commit) => invoke<Undone>("undo_commit", { commit }),
    findUnder: (root, spec, maxNotes) => invoke<NoteMatches[]>("find_under", { root, spec, maxNotes: maxNotes ?? null }),
    replaceUnder: (request) => invoke<Replaced>("replace_under", { request }),
    findWithin: (scope, spec, maxNotes) => invoke<NoteMatches[]>("find_within", { scope, spec, maxNotes: maxNotes ?? null }),
    replaceWithin: (request) => invoke<Replaced>("replace_within", { request }),
    graph: (scope) => invoke<VaultGraph>("vault_graph", { scope }),
    // This call always keeps the page (a page saved before makes a snapshot); `clipPage` asks first.
    clipUrl: async (url) => {
      const outcome = await invoke<ClipOutcome>("clip_url", { url, again: true });
      if (outcome.kind === "saved") return outcome.note;
      if (outcome.kind === "pdf") throw new PdfAddress(outcome.url);
      throw new Error("That page is already saved");
    },
    trustSession: (session, minutes) => invoke<void>("trust_session", { session, minutes }),
    commitChanges: (rev) => invoke<ChangedFile[]>("commit_changes", { rev }),
    agentMarks: (path) => invoke<AgentMark[]>("agent_marks", { path }),
    acceptAgentMarks: (path) => invoke<void>("accept_agent_marks", { path }),
    agentMarked: (paths) => invoke<string[]>("agent_marked", { paths }),
    ...tauriDiagrams,
    ...tauriAnimations,
    ...tauriProjects,
    ...tauriCollections,
    ...tauriAnnotations,
    ...tauriReferences,
    ...tauriBundles,
    ...tauriHealth,
    ...tauriAutomations,
    ...tauriRescue,
    ...tauriSearch,
    ...tauriAgentModes,
    ...tauriAgentsNow,
    ...tauriBatch,
    ...tauriPlans,
    ...tauriTagChanges,
    ...tauriJournals,
    ...tauriMoves,
    ...tauriRevisions,
    watch: watchVault,
  };
}

/** The core places nodes on whole pixels. */
function wholePixels(change: BoardChange): BoardChange {
  const out: Record<string, unknown> = { ...change };
  for (const key of ["x", "y", "width", "height"]) {
    const value = out[key];
    if (typeof value === "number") out[key] = Math.round(value);
  }
  return out as BoardChange;
}
