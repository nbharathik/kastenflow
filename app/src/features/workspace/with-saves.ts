// The vault client as the window uses it, with what waits in the window saved
// first. A page holds what is typed in it for a moment (the editor reports it
// after a pause, and it is saved after a longer one), so a call that changes,
// moves, copies or hands on that page from somewhere else would miss the last
// words, or have them saved over it. Each such call has them saved first
// (page/open-page.ts), and is not made when they cannot be. The pages open on a
// file it changed take its answer in at once, so that their next save builds on
// it, and a save asked for while a page is being moved goes to where it went.
// The lists say which calls those are; the compiler names a call that is in
// none of them when the client grows.

import type { MergedNotes, MovedBlocks } from "../../lib/vault/move-types";
import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { deckNow, deckWent } from "./deck-went";
import { nowAt } from "./drafts";
import { pathsOf, tellOtherWindows } from "./own-window";
import { forgetAhead } from "./page/ahead";
import { NotSavedError } from "./page/not-saved";
import { flushAllFor, flushMadeFor, flushOpenPage, flushPath, pagesMoved, reloadOpenPage, takeIn, track } from "./page/open-page";
import type { MethodName } from "./with-drafts";

/** About the one file their first argument names: what waits in it is saved first. */
const PAGE = [
  "append", "nameBlock", "setTask", "useAsSkill", "replaceSection", "applyTemplate", "updateProps", "setTags", "setProjectState", "projectStanding", "setHiddenFromAi", "reorderChildren", "duplicate", "saveAsTemplate",
  "restoreVersion", "nameVersion", "acceptAgentMarks", "pageBlocks", "duplicateDiagram", "duplicateBoard", "createBoardFrom", "saveBoardTemplate",
  "addComment", "replyComment", "editComment", "resolveComment", "reanchorComment", "addTextHighlight", "editTextHighlight", "moveTextHighlight", "removeTextHighlight",
  "putBackTextHighlight", "textHighlightCard",
] as const satisfies readonly MethodName[];

/** About the file their first argument names, and others with it (its sub-pages, the links to it): everything is saved first, that file for certain. */
const MOVES = ["move", "moveToInbox", "nest", "convert", "pageToProject", "trash", "renameDiagram", "moveDiagram", "renameBoard", "moveBoard", "moveBlocks", "mergeNotes", "moveDeck"] as const satisfies readonly MethodName[];

/** May change any file, or reads them all for a plan: everything that can be is saved first. A page that cannot be saved keeps its words, and joins them with the change later. */
const ANY = [
  "undoCommit", "undoSession", "undoSessionPage", "acceptProposal", "acceptProposalHunks", "settleProposalPart", "replaceUnder", "replaceWithin", "runBatch", "checkPlan", "tidyProject", "applyPlan", "addTagToMany", "changeTasks", "renameCitationKey", "saveDecks", "journalAppend",
  "importNotes", "trashAssets", "keepCopy", "changeTagProperties", "renameTag", "undoTagChange", "renameSource", "sourceNotes", "automationRun", "automationApply",
] as const satisfies readonly MethodName[];

/** Put the vault back, or hand on more than one file: not without everything saved. */
const WHOLE = ["restoreVault", "restoreProjectTo", "restoreToCheckpoint", "exportProject", "saveProjectSetup"] as const satisfies readonly MethodName[];

/** An editor's own saves, and changes to files no page is open on: nothing is saved before them, but they are waited for. */
const SAVES = [
  "create", "addSkill", "saveBody", "setMeta", "rename", "journal", "capture", "restore", "restoreBoard", "restoreDeck", "restoreDiagram", "restoreCollection",
  "createBoard", "addToBoard", "addSticky", "connect", "group", "boardApply",
  "createDeck", "saveDeck", "createDeckTemplate", "saveLibraryLayout", "removeLibraryLayout", "saveBrandKit", "saveMathMacros", "saveVoice", "removeVoice", "saveAiAction",
  "createDiagram", "saveDiagram", "saveDiagramPreview", "saveAsset", "addAsset", "setAssetMeta",
  "setTagViews", "setTagProperties", "setConfig", "createCollection", "updateCollection", "renameCollection", "trashCollection",
  "addHighlight", "editHighlight", "removeHighlight", "highlightCard", "addHighlights", "putBackHighlights", "rereadHighlights", "trashSource", "restoreSource", "addReference", "updateReference", "replaceReference", "adoptBib",
  "rejectProposal", "setAgentPolicy", "setAgentAccess", "setAgentOwnMode", "renameSetup", "trashSetup",
  "createAnimation", "editAnimation", "trashAnimation", "restoreAnimation", "restoreAssets", "automationSave", "automationTrash",
] as const satisfies readonly MethodName[];

/** Names of the client's calls: one it does not have does not compile. */
type Names<Name extends MethodName> = Name;

/** Reads, new things that touch no file here, and what takes long (the network, a whole vault): left as they are. */
type Left = Names<
  | "list" | "notesAt" | "read" | "search" | "searchThings" | "backlinks" | "projectContents" | "listTrash" | "readTrashed" | "emptyTrash" | "mentions" | "dayMentions" | "related" | "tasks" | "noteTasks"
  | "history" | "version" | "namedVersions" | "missingTemplates" | "addStarterTemplates" | "kits" | "addKit" | "addTour" | "commitEdits" | "status" | "startHistory"
  | "pushNow" | "getConfig" | "verify" | "noteStats" | "tagSchemas" | "tagFormulas" | "checkFormula" | "boards" | "boardTemplates" | "board" | "boardsWith" | "decks" | "deck"
  | "searchSlides" | "references" | "deckTemplates" | "layoutLibrary" | "libraryLayout" | "brandKit" | "mathMacros" | "voice" | "voiceSound" | "diagrams" | "diagram" | "diagramPreview" | "diagramDraftSvg"
  | "importDiagram" | "proposals" | "sessions" | "activityDigest" | "happened" | "trustSession" | "trustedSessions" | "commitChanges" | "agentMarks" | "agentMarked" | "watch"
  | "importSource" | "readAsset" | "assetTables" | "assetTable" | "assets" | "asset" | "assetThumb" | "assetUsage" | "assetsUsage" | "saveDownload" | "readSource" | "sources"
  | "highlights" | "allHighlights" | "planImport" | "cancelImport" | "onImportProgress" | "findUnder" | "graph" | "setupSkills" | "projectSummaries" | "listSetups"
  | "previewSetup" | "applySetup" | "previewProjectSetup" | "collections" | "collection" | "capturedFrom" | "clipPage" | "comments" | "textHighlights" | "allTextHighlights" | "fetchSource"
  | "bibliography" | "checkReference" | "suggestKey" | "referenceUses" | "planKeyRename" | "planExport" | "vaultHealth" | "vaultActivity" | "rescanVault"
  | "projectBack" | "startHistoryAgain" | "historyFromBackup" | "trustGitFolder" | "cleanGitFolder" | "writeSettingsAgain" | "vaultMoved" | "answerVaultMoved" | "vaultId" | "joinDesk"
  | "agentsNow" | "untrustSession" | "testAgentServer"
  | "agentPolicy" | "hiddenFromAi" | "checkpoints" | "newTagFile" | "projectJournalsOn" | "revision"
  | "planTagProperties" | "planTagRename"
  | "automations" | "automationSwitch" | "automationTry" | "automationStop" | "automationRuns" | "automationChanges" | "automationRecalc" | "automationDiscard"
  | "automationEngines" | "automationEstimate" | "onAutomationsChanged"
  | "animations" | "animation" | "animationKnown" | "allowAnimation" | "animationsToDraw"
  | "findNotes" | "findPassages" | "searchOldText" | "oldTextState" | "setOldText" | "findWithin"
>;

type Listed = (typeof PAGE | typeof MOVES | typeof ANY | typeof WHOLE | typeof SAVES)[number] | Left;
/** Does not compile while a call is in none of the lists; the error names it. */
const COMPLETE: [Exclude<MethodName, Listed>] extends [never] ? true : Exclude<MethodName, Listed> = true;
void COMPLETE;

type Call = (...args: unknown[]) => Promise<unknown>;

/** Has everything saved, or stops with a sentence naming what could not be. */
async function everything(): Promise<void> {
  const left = await flushOpenPage();
  if (left.length > 0) throw new NotSavedError(left);
}

/** What is done before each call that needs it; the first argument is the call's path where the list says so. */
const FIRST = new Map<string, (path: string) => Promise<unknown>>([
  ...PAGE.map((name) => [name, (path: string) => flushPath(path)] as const),
  ...MOVES.map((name) => [name, (path: string) => flushAllFor(path)] as const),
  ...ANY.map((name) => [name, () => flushOpenPage()] as const),
  ...WHOLE.map((name) => [name, everything] as const),
  // A page still to be made asks for this with its first word (with-drafts.ts), so this never waits for one.
  ["pageToProject", (path: string) => flushMadeFor(path)] as const,
]);
const WAITED = new Set<string>([...FIRST.keys(), ...SAVES]);
/** The calls that write only the file they name. Any other one here can reach more (links to a page, a batch), so nothing read ahead is trusted after it. */
const ONE_FILE = new Set<string>([...PAGE, "saveBody", "setMeta"] satisfies MethodName[]);
/** The calls that can put a page's file somewhere else. */
const MOVED = new Set<string>(["rename", "move", "moveToInbox", "nest", "convert", "pageToProject", "moveDeck"] satisfies MethodName[]);
/** What an open page or deck saves itself with. */
const OWN_SAVE = new Set<string>(["saveBody", "setMeta", "saveDeck"] satisfies MethodName[]);

/** The calls that move text between pages: each answers with the page asked about, and names the others it wrote. */
const TEXT_MOVED = new Set<string>(["moveBlocks", "mergeNotes"] satisfies MethodName[]);

const has = <K extends string>(value: unknown, key: K): value is Record<K, unknown> => typeof value === "object" && value !== null && key in value;
const isNote = (answer: unknown): answer is NoteFile => has(answer, "meta") && has(answer, "hash") && has(answer, "text");

/** The pages a call answers with, as it left them: one, or those of a change to many. */
const notesOf = (answer: unknown): NoteFile[] => (isNote(answer) ? [answer] : has(answer, "notes") && Array.isArray(answer.notes) ? answer.notes.filter(isNote) : []);

/** Where the files a call was about are after it: the one it named, and what moved with it. */
function movesOf(from: string, answer: unknown): Map<string, string> {
  const moves = new Map(has(answer, "moves") && Array.isArray(answer.moves) ? (answer.moves as [string, string][]) : []);
  const note = has(answer, "note") ? answer.note : answer;
  if (isNote(note)) moves.set(nowAt(from), note.meta.path);
  return moves;
}

/** Has the pages open on what moved text changed take it in. */
function takeInMoved(answer: MovedBlocks | MergedNotes): void {
  takeIn(answer.note);
  for (const path of ["page" in answer ? answer.page.path : null, ...answer.relinked]) if (path !== null) reloadOpenPage(path);
}

/** `client`, with the waiting edits a call depends on saved before it. */
export function withSaves(client: VaultClient): VaultClient {
  /** The moves asked for and not answered yet. What a page saves meanwhile waits for them, and goes to where its file went. */
  let moving: Promise<Map<string, string>> | null = null;

  const move = async (value: Call, args: unknown[]): Promise<unknown> => {
    const work = value(...args);
    const landed = work.then(
      (answer) => movesOf(args[0] as string, answer),
      () => new Map<string, string>(),
    );
    const before = moving;
    const both = before ? Promise.all([before, landed]).then(([a, b]) => new Map([...a, ...b])) : landed;
    moving = both;
    void both.then(() => {
      if (moving === both) moving = null;
    });
    const answer = await work;
    const moves = await landed;
    for (const [from, to] of moves) if (from.endsWith(".deck")) deckWent(from, to);
    pagesMoved(moves);
    return answer;
  };

  /** A save of an open page: `args[0]` is its path. */
  const save = async (value: Call, args: unknown[]): Promise<unknown> => {
    const moves = await moving!;
    const path = args[0] as string;
    return value(moves.get(nowAt(path)) ?? path, ...args.slice(1));
  };

  // The editor of a deck that was moved writes its last words as it closes, under the path it had. No deck is there any more.
  const { saveDeck } = client;
  if (saveDeck)
    client = {
      ...client,
      saveDeck: (path, text, baseHash) =>
        saveDeck(path, text, baseHash).catch((error: unknown) => {
          const now = deckNow(path);
          if (now === path) throw error;
          return saveDeck(now, text, baseHash);
        }),
    };

  const out: Record<string, unknown> = { ...client };
  for (const [name, value] of Object.entries(client) as [string, Call][]) {
    if (!WAITED.has(name)) continue;
    const first = FIRST.get(name);
    const call = async (...args: unknown[]) => {
      if (first) await first(args[0] as string);
      // Before the write, for whoever opens the page meanwhile, and after it, for a read that crossed it.
      const written = () => forgetAhead(ONE_FILE.has(name) ? [args[0] as string] : undefined);
      written();
      try {
        const answer = MOVED.has(name) ? await move(value, args) : moving && OWN_SAVE.has(name) ? await save(value, args) : await value(...args);
        if (first) notesOf(answer).forEach(takeIn);
        if (name === "nameBlock") takeIn((answer as { note: NoteFile }).note);
        if (TEXT_MOVED.has(name)) takeInMoved(answer as MovedBlocks | MergedNotes);
        tellOtherWindows(pathsOf(args, answer), MOVED.has(name) ? movesOf(args[0] as string, answer) : undefined);
        return answer;
      } finally {
        written();
      }
    };
    // Under way from the moment it is asked for, not only once the vault has it: what is saved first takes a while too.
    out[name] = (...args: unknown[]) => track(call(...args));
  }
  return out as unknown as VaultClient;
}
