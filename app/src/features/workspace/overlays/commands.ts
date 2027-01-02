// Everything the palette can run. Keys for them live in the person's keymap
// (features/shortcuts); the page editor's own keys are listed here for the
// shortcut sheet.

import { inTauri } from "../../../lib/api";
import { useShell } from "../../../lib/store";
import { addDays, isoDay } from "../../../lib/dates";
import { zoomBy } from "../../../lib/zoom";
import { dayOfPath, journalOf } from "../../journal/day-path";
import { pickDay } from "../../journal/pick-day";
import { commands as pluginCommands } from "../../../plugins/contributions";
import { pluginManageCommands } from "../../../plugins/manage-commands";
import { AGENT_MODE_COMMANDS } from "../../agents/commands";
import { BOARD_COMMANDS } from "../../boards/commands";
import { startNewBoard } from "../../boards/store";
import { useSlideNumbers } from "../../slides/slide-numbers-state";
import { goToSlides } from "../../slides/return-to-slides";
import { startNewDeck } from "../../slides/store";
import { writeTalk } from "../../talk/state";
import { onBrowserTab, openWebTab } from "../../browser/commands";
import { chatShortcut, focusComposer } from "../../chat/focus";
import { chatIsOpen, useFront } from "../../chat/front";
import { newAutomation } from "../../automations/requests";
import { newCollection } from "../../collections/requests";
import { capturesPlace } from "../../extension/captures";
import { designHome, editHome } from "../../home/own-home-menu";
import { openLibrary, searchLibrary } from "../../library/request";
import { lettersAfterThis } from "../../letters/start";
import { replaceInMany } from "../../search/replace/replace-state";
import { pickPdfs } from "../../sources/import";
import { openMathsDialog } from "../../maths/dialog";
import { openCompare } from "../../sources/compare/compare-state";
import { openAddPaper } from "../../references/add-state";
import { insertCitation } from "../../pages/editor/cite/registry";
import { openHistory } from "../../panel/panel-store";
import { flipTheme } from "../theme";
import { usePrefs } from "../prefs";
import { hasOwnWindow } from "../own-page";
import { openInOwnWindow } from "../own-window";
import { showKeptWords } from "../page/kept-words";
import { saveNow } from "../page/save-notice";
import { projectOfView } from "../project-place";
import { leftUnsaved } from "../page/unsaved";
import { moveStep } from "../reorder";
import { canStepBack, canStepForward, stepBack, stepForward } from "../step";
import { homePage } from "../home-page";
import { useWorkspace } from "../store";
import { goToLastTyped } from "../go-typed";
import { showNotices } from "../notices";
import { nextSteps, redoStep, undoStep } from "../undo";
import { movable, noteAt } from "../tree";
import { foldAllSections } from "../../pages/editor/sections/registry";
import { exportCurrentProject, exportOpenPage, printOpenPage } from "../../projects/export/request";
import { askNewStudio } from "../../studio/requests";
import { openProjectHere, openProjectJournalHere } from "../../projects/panel/open";
import { newSkill } from "../../skills/page";
import { setUpSkills } from "../../projects/skills/setup-skills";
import { saveCurrentProjectAsSetup } from "../../projects/setups/request";
import { trashCurrentProject } from "../../projects/trash/request";
import { openSettingsAt } from "../views/settings/jump";
import { openBackupWizard } from "../../backup/wizard";
import { openClash } from "../../clashes/open";
import { useVaultStatus } from "../status";
import { SMART_AUTHOR_COMMANDS } from "../../smart/author/commands";
import { databaseCommands } from "../../tags/commands";
import { renameTagInFront } from "../../tags/rename/request";
import { newTag } from "../../tags/requests";
import type { Need } from "./needs";
import { WINDOW_COMMANDS } from "./window-commands";
import { PAGE_COMMANDS } from "./page-commands";
import { closeTab, outOfFocusMode, pinPage, reopenTab, switchSidebar, switchSidebarCards, switchWidth, togglePanel, toggleStack } from "./window-actions";
import { useRunningChats } from "../../../shell/running-chats";
import { openHome } from "../../../shell/tab-actions";
import { captureCard } from "../capture-card";

export interface Command {
  id: string;
  label: string;
  /** Extra words the palette matches. */
  words?: string;
  /** What must be open for it to do anything: without that the palette leaves it out, and its key says so. */
  needs?: Need;
  /** Whether it applies here; without it, always. */
  when?(): boolean;
  /** What its key says where it does not apply, as a short sentence. */
  why?: string;
  run(): void;
}

const workspace = () => useWorkspace.getState();
const shell = () => useShell.getState();

export const COMMANDS: Command[] = [
  { id: "new-page", label: "New page", words: "create add", run: () => newPageHere() },
  { id: "form", label: "New with a form…", words: "add entry tag database properties fill in log expenses contacts survey", run: () => void import("../../forms/open").then((m) => m.chooseForm()) },
  { id: "back", label: "Back", words: "go to previous page before return history", when: canStepBack, why: "Nothing to go back to in this tab", run: stepBack },
  { id: "forward", label: "Forward", words: "go to next page again history", when: canStepForward, why: "Nothing to go forward to in this tab", run: stepForward },
  { id: "last-typed", label: "Go to where you last typed", words: "back last edit cursor caret write previous place again before", run: goToLastTyped },
  { id: "templates", label: "New page from a template…", words: "template gallery travel trip meeting recipe budget plan spec", run: () => shell().openGallery({}) },
  { id: "kits", label: "Add a starter kit…", words: "kit daily planner second brain para zettelkasten gtd getting things done", run: () => shell().openGallery({ kits: true }) },
  { id: "new-card", label: "Quick note", words: "capture card thought inbox create", run: () => captureCard() },
  { id: "journal", label: "Journal", words: "daily day today diary", run: () => workspace().go({ view: "journal" }) },
  { id: "prev-day", label: "Journal: previous day", words: "yesterday back earlier day before", run: () => stepDay(-1) },
  { id: "next-day", label: "Journal: next day", words: "tomorrow forward later day after", run: () => stepDay(1) },
  { id: "journal-page", label: "Open today's journal page", words: "daily day today diary", run: () => void workspace().openJournal() },
  { id: "home", label: "Go to Home", words: "start", run: () => workspace().go({ view: "home" }) },
  { id: "home-edit", label: "Edit Home as a page", words: "customize own start page dashboard design blocks widgets", when: () => homePage(workspace().notes) === null, why: "Home is a page of yours already: change it where it stands", run: editHome },
  { id: "home-design", label: "Ask AI to design Home", words: "customize own start page dashboard assistant custom layout", run: designHome },
  { id: "inbox", label: "Go to Inbox", run: () => workspace().go({ view: "inbox" }) },
  { id: "captures", label: "Go to Captures", words: "capture clip web pages links saved browser extension table database", run: () => workspace().go(capturesPlace) },
  { id: "library", label: "Go to All notes", words: "card library cards pages table every note", run: () => workspace().go({ view: "library" }) },
  { id: "animations", label: "Go to Animations", words: "library moving pictures interactive simulation svg gallery", run: () => openLibrary("", "animation") },
  { id: "search", label: "Search everything", words: "find full text filter tag project", run: () => searchLibrary() },
  { id: "replace-many", label: "Replace in many pages…", words: "find replace all project vault", run: () => replaceInMany() },
  { id: "tasks", label: "Go to Tasks", words: "todo to-do checklist", run: () => workspace().go({ view: "tasks" }) },
  { id: "tags", label: "Go to Tags", words: "tag database kanban board table properties schema", run: () => workspace().go({ view: "tags" }) },
  { id: "rename-tag", label: "Rename or merge a tag…", words: "database hashtag change name combine join everywhere", run: renameTagInFront },
  { id: "collections", label: "Go to Collections", words: "saved searches queries filters smart lists", run: () => workspace().go({ view: "collections" }) },
  { id: "new-tag", label: "New tag…", words: "create tag database table properties", run: () => newTag() },
  { id: "new-studio", label: "New Studio…", words: "create project agent writes web page app", when: inTauri, why: "A Studio needs the desktop app", run: () => askNewStudio(true) },
  { id: "new-collection", label: "New collection…", words: "save search saved filter smart list query create", run: () => newCollection() },
  { id: "automations", label: "Go to Automations", words: "workflow routine schedule by itself automatic trigger agent run every week", run: () => workspace().go({ view: "automations" }) },
  { id: "new-automation", label: "New automation…", words: "workflow routine schedule automatic trigger create make agent every week", run: () => newAutomation() },
  { id: "calendar", label: "Go to Calendar", words: "month week dates due schedule", run: () => workspace().go({ view: "calendar" }) },
  { id: "boards", label: "Go to Whiteboards", words: "board canvas map spatial heptabase", run: () => workspace().go({ view: "boards" }) },
  { id: "new-board", label: "New whiteboard", words: "board canvas map brainstorm create", run: () => startNewBoard() },
  { id: "slides", label: "Go to Slides", words: "decks presentation talk powerpoint continue back return", run: () => goToSlides() },
  { id: "new-deck", label: "New deck", words: "slides presentation talk powerpoint create", run: () => startNewDeck() },
  { id: "write-talk", label: "Write a talk", words: "slides presentation speak deck page new create outline", run: () => void writeTalk() },
  { id: "slide-numbers-off", label: "Turn off slide numbers in every deck…", words: "slides decks presentation page numbers footer remove hide all", run: () => useSlideNumbers.getState().show() },
  { id: "highlights", label: "Go to Highlights", words: "pdf reader sources papers annotations quotes", run: () => workspace().go({ view: "highlights" }) },
  { id: "references", label: "Go to References", words: "bibliography citations bibtex papers zotero doi arxiv cite sources library", run: () => workspace().go({ view: "references" }) },
  { id: "add-paper", label: "Add a paper…", words: "reference bibtex doi arxiv citation cite paste bibliography new", run: () => openAddPaper() },
  { id: "insert-citation", label: "Insert citation…", words: "insert cite reference bibliography pandoc [@ paper source", run: () => void insertCitation() },
  { id: "maths-commands", label: "Your maths commands…", words: "latex macros newcommand formulas katex equation shortcuts define", run: () => openMathsDialog() },
  { id: "compare-papers", label: "Compare papers…", words: "comparison table synthesis literature review sources outline evidence", run: () => openCompare() },
  { id: "graph", label: "Open graph", words: "go to links network map connections backlinks orphans ghosts missing pages", run: () => workspace().go({ view: "graph" }) },
  { id: "graph-page", label: "Graph around this page", words: "local links neighbours network connections", needs: "place", run: () => workspace().openRight({ view: "graph", path: workspace().place.path }) },
  // The browser's own commands ("Open browser", capture the page…) come from the browser plugin (plugins/browser).
  { id: "extension-pair", label: "Browser extension: pair with Chrome or Edge…", words: "connect code settings capture clip web send", run: () => openSettingsAt({ group: "extension", row: "extension.pair" }) },
  { id: "projects", label: "Go to Projects", words: "all projects gallery hub status health overdue stale review archive pin organise", run: () => workspace().go({ view: "projects" }) },
  { id: "skills", label: "Go to Skills", words: "skill style memory assistant ai agent instructions how i write preferences", run: () => workspace().go({ view: "skills" }) },
  { id: "new-skill", label: "New skill…", words: "style memory assistant ai agent instructions teach create", run: () => newSkill() },
  { id: "ready-skills", label: "Add a ready skill…", words: "style assistant ai agent instructions gallery meeting proofread slides", run: () => newSkill("ready") },
  { id: "setup-skills", label: "Set up Skills", words: "skill style memory assistant ai agent instructions how i write preferences notion project", run: () => void setUpSkills() },
  { id: "triage", label: "Sort the Inbox", words: "triage inbox notes captures clip sort process keys later archive defer reading one at a time", run: () => workspace().go({ view: "inbox", path: "triage" }) },
  { id: "review-daily", label: "Daily review", words: "today day overdue due captures routine check in", run: () => workspace().go({ view: "reviews", path: "daily" }) },
  { id: "review-weekly", label: "Weekly review", words: "week routine decisions completed projects reminder look back", run: () => workspace().go({ view: "reviews", path: "weekly" }) },
  { id: "calendar-subscribe", label: "Subscribe to a calendar…", words: "calendar ics ical google outlook icloud webcal feed url add events", run: () => openSettingsAt({ group: "calendar", row: "calendar.subscribe" }) },
  { id: "project-overview", label: "Open project overview", words: "project expand full screen tabs tables captures tasks board dashboard", run: () => openProjectHere() },
  { id: "project-panel", label: "Open project overview in the panel", words: "project tab right status progress pinned page tree quick add", run: () => openProjectHere("panel") },
  { id: "project-side", label: "Open project overview in a side peek", words: "project look over beside status progress", run: () => openProjectHere("side") },
  { id: "project-full", label: "Open project overview full size", words: "project expand full screen tabs tables captures tasks board dashboard", run: () => openProjectHere("full") },
  { id: "project-journal", label: "Open project journal", words: "project diary daily day today log write", run: () => openProjectJournalHere() },
  { id: "project-layout", label: "Change project layout", words: "project page columns board notes timeline tasks sub-pages arrange", run: () => void import("../../projects/layouts/request").then((m) => m.changeCurrentLayout()) },
  { id: "import-pdf", label: "Import a PDF…", words: "open file paper source reader highlight", run: () => pickPdfs() },
  { id: "import-notes", label: "Import notes…", words: "obsidian notion logseq roam evernote bear apple notes heptabase markdown vault zip export migrate move bring", run: () => workspace().go({ view: "import" }) },
  { id: "save-project-setup", label: "Save project as a setup…", words: "template kit start new project copy structure pages tags reuse save as setup", run: () => saveCurrentProjectAsSetup() },
  { id: "agents", label: "Go to Agents", words: "who is working now claude code codex terminal mcp connect pause turn off trust undo automations", run: () => workspace().go({ view: "agents" }) },
  { id: "published", label: "Go to Published", words: "web site public link online share taken back pages", run: () => workspace().go({ view: "published" }) },
  { id: "export-page", label: "Export this page…", words: "pdf word docx html web page markdown save as download share send file", needs: "page", run: () => exportOpenPage() },
  { id: "export-project", label: "Export a project…", words: "pdf word html markdown bundle share copy folder send give project export backup package", run: () => exportCurrentProject() },
  { id: "chat-dock", label: "Chat about the pages open", words: "ai ask assistant chat dock side panel pop-up claude message box focus", run: () => chatShortcut() },
  { id: "chat-add-selection", label: "Add selection to chat", words: "ai snippet quote context selected text keep ask", run: () => void import("../../chat/selection/add").then((m) => m.addSelectionToChat()) },
  { id: "chat-copy-answer", label: "Copy the last chat answer", words: "ai assistant reply copy clipboard response", run: () => void import("../../chat/keys").then((m) => m.copyShownAnswer()) },
  { id: "chat-focus", label: "Go to the chat message box", words: "ai assistant type write message focus cursor", run: focusComposer },
  { id: "running-chats", label: "Show running chats", words: "agents working background paused progress chats busy", run: () => outOfFocusMode(() => useRunningChats.getState().show(true)) },
  { id: "chat", label: "Go to Chat", words: "ai assistant ask claude model llm conversation", run: () => workspace().go({ view: "chat" }) },
  { id: "new-chat", label: "New chat", words: "ai assistant ask claude start conversation create", run: () => void newChat() },
  { id: "trash", label: "Go to Trash", words: "deleted restore", run: () => workspace().go({ view: "trash" }) },
  { id: "history", label: "Go to History", words: "changes versions agents sessions undo", run: () => workspace().go({ view: "history" }) },
  { id: "agents-today", label: "What agents did today", words: "agents routines digest changes today claude codex undo history", run: () => workspace().go({ view: "history", path: "today-by-agents" }) },
  { id: "review", label: "Go to Review", words: "agents proposals accept reject", run: () => workspace().go({ view: "review" }) },
  { id: "backup-setup", label: "Set up backup", words: "keep notes safe github git folder drive sync copy protect restore", run: () => openBackupWizard() },
  { id: "backup-now", label: "Back up now", words: "backup push save copy github sync send", run: () => void import("../../backup/back-up-now").then((m) => m.runBackUpNow()) },
  { id: "backup-latest", label: "Get latest", words: "backup pull fetch sync another computer bring in changes", run: () => void import("../../backup/latest").then((m) => m.runGetLatest()) },
  { id: "backup-github", label: "Open backup on GitHub", words: "backup repository web page browser", run: () => void import("../../backup/back-up-now").then((m) => m.openBackupOnGitHub(useVaultStatus.getState().status?.remote ?? null)) },
  { id: "clashes", label: "Settle pages changed on two computers", words: "conflict clash copy versions sync merge choose mine theirs both", run: () => openClash() },
  { id: "settings", label: "Settings", words: "preferences options search", run: () => openSettingsAt({ focusSearch: true }) },
  { id: "theme", label: "Switch light / dark", words: "theme dark mode night", run: () => toggleTheme() },
  { id: "sidebar", label: "Show or hide the sidebar", run: switchSidebar },
  { id: "panel", label: "Show or hide the right panel", words: "outline properties tags links backlinks details word count", run: togglePanel },
  { id: "page-history", label: "Page history", words: "versions restore time machine undo", needs: "page", run: () => outOfFocusMode(openHistory) },
  { id: "focus", label: "Focus mode", words: "zen distraction free", run: () => shell().toggleFocus() },
  { id: "markdown", label: "Show the Markdown file", words: "source raw", needs: "page", run: () => shell().toggleSource() },
  { id: "fold-sections", label: "Fold all sections", words: "collapse close divider hide ---", needs: "page", run: () => foldSectionsOfPage(true) },
  { id: "unfold-sections", label: "Unfold all sections", words: "expand open divider show ---", needs: "page", run: () => foldSectionsOfPage(false) },
  { id: "move", label: "Move this page to…", words: "project relocate file", needs: "movable", run: () => moveOpenPage() },
  { id: "duplicate", label: "Duplicate this page", words: "copy clone", needs: "movable", run: () => onOpenPage((path) => void workspace().duplicate(path)) },
  { id: "move-up", label: "Move this page up", words: "order sub-page earlier higher reorder sidebar", needs: "movable", run: () => onOpenPage((path) => void moveStep(path, -1)) },
  { id: "move-down", label: "Move this page down", words: "order sub-page later lower reorder sidebar", needs: "movable", run: () => onOpenPage((path) => void moveStep(path, 1)) },
  { id: "full-width", label: "Full width pages", words: "wide", run: () => switchWidth("full") },
  { id: "wide-pages", label: "Wide pages", words: "width column mid", run: () => switchWidth("wide") },
  { id: "print", label: "Print or save as PDF", words: "export pdf paper", run: () => printOpenPage() },
  { id: "save", label: "Save now", run: () => void saveNow() },
  { id: "new-tab", label: "New tab", words: "open", run: () => newTab() },
  { id: "close-tab", label: "Close tab", run: closeTab },
  { id: "reopen-tab", label: "Reopen closed tab", words: "undo close", run: reopenTab },
  { id: "split", label: "Open in split view", words: "side by side pane", run: () => workspace().splitRight() },
  { id: "open-right", label: "Open this page to the right", words: "beside next pane side by side", run: () => workspace().openRight(workspace().place) },
  {
    id: "own-window",
    label: "Open in its own window",
    words: "second screen separate detach pop out monitor",
    needs: "place",
    run: () => {
      const { path } = workspace().place;
      if (path && hasOwnWindow(path)) void openInOwnWindow(path);
      else workspace().toast("Only a page, a whiteboard or a deck can have a window of its own");
    },
  },
  { id: "pin-page", label: "Pin or unpin this page in the sidebar", words: "top project favourite keep", needs: "movable", run: () => onOpenPage(pinPage) },
  { id: "sidebar-cards", label: "Show or hide quick notes under projects in the sidebar", words: "cards captures inbox notes list short", run: switchSidebarCards },
  { id: "stack", label: "Show or hide the side stack", words: "quick glance heptabase cards side panel beside", run: toggleStack },
  { id: "stack-page", label: "Open this page in the side stack", words: "quick glance beside heptabase", needs: "movable", run: () => onOpenPage((path) => workspace().openInStack(path)) },
  { id: "kept-words", label: "Words that were not saved", words: "recover unsaved lost typing crash restore kept", when: () => leftUnsaved().length > 0, why: "Every word was saved: none are kept here", run: showKeptWords },
  { id: "notices", label: "Show the last notices", words: "messages toast notifications errors log what happened", run: () => showNotices(true) },
  { id: "letters", label: "Letters on everything that can be pressed", words: "keyboard hints vimium link hints press click without mouse accessibility", run: lettersAfterThis },
  { id: "shortcuts", label: "Keyboard shortcuts", words: "help keys", run: () => shell().setShortcuts(true) },
  ...PAGE_COMMANDS,
  // After "Go to Trash" and the page's own: what matches a search equally well keeps this order.
  { id: "trash-project", label: "Move a project to the trash…", words: "delete remove bin project whole everything", run: () => trashCurrentProject() },
  ...SMART_AUTHOR_COMMANDS,
  ...WINDOW_COMMANDS,
  ...BOARD_COMMANDS,
  ...AGENT_MODE_COMMANDS,
  { id: "zoom-in", label: "Zoom in", words: "bigger larger scale magnify", run: () => void zoomBy(1).then(sayZoom) },
  { id: "zoom-out", label: "Zoom out", words: "smaller scale", run: () => void zoomBy(-1).then(sayZoom) },
  { id: "zoom-reset", label: "Actual size", words: "zoom reset 100", run: () => void zoomBy(0).then(sayZoom) },
];

/** Undo and redo by name, while there is something to take back or do again. */
function undoCommands(): Command[] {
  const { undo, redo } = nextSteps();
  return [
    ...(undo ? [{ id: "undo", label: `Undo: ${undo.text}`, words: "take back revert last", run: () => void undoStep(undo.id) }] : []),
    ...(redo ? [{ id: "redo", label: `Redo: ${redo.text}`, words: "do again repeat undone", run: () => void redoStep(redo.id) }] : []),
  ];
}

/** The app's own commands, then those of the plugins that are on. */
export const allCommands = (): Command[] => [...COMMANDS, ...undoCommands(), ...databaseCommands(), ...pluginManageCommands(), ...pluginCommands()];

/** A new chat, in the window's chat used last when one is open, else in the Chat view. */
async function newChat(): Promise<void> {
  const chat = await import("../../chat/view/new-chat");
  chat.newChat();
  if (chatIsOpen(useFront.getState().front)) focusComposer();
  else workspace().go({ view: "chat" });
}

/** One size at a time: a few steps in a row do not fill the corner with sizes that are over. */
const sayZoom = (level: number) => {
  const { toasts, dismiss, toast } = workspace();
  for (const { id, text } of toasts) if (/^Zoom \d+%$/.test(text)) dismiss(id);
  toast(`Zoom ${Math.round(level * 100)}%`);
};

/** A new tab like the one in front: another browser tab beside a browser tab (Ctrl+T in a browser), else Home. */
export function newTab(): void {
  if (onBrowserTab()) openWebTab();
  else openHome();
}

/** Folds or unfolds every section of the page in front, saying how to make some when it has none. */
function foldSectionsOfPage(folded: boolean): void {
  if (foldAllSections(folded) === 0) workspace().toast("This page has no sections yet: a line of --- starts one.");
}

/** Runs `action` on the open page when it is a page or card. */
function onOpenPage(action: (path: string) => void): void {
  const { place, notes } = workspace();
  const note = place.view === "page" && place.path ? noteAt(notes, place.path) : undefined;
  if (note && movable(note)) action(note.path);
}

/** The journal a day before or after the one shown, or today's neighbour. */
function stepDay(by: number): void {
  const { place } = workspace();
  const today = isoDay(new Date());
  const shown = place.view === "journal" ? place.path : undefined;
  pickDay(addDays(dayOfPath(shown, today), by), undefined, journalOf(shown));
}

function moveOpenPage(): void {
  onOpenPage((path) => shell().setMoving(path));
}

export function toggleTheme(): void {
  const prefs = usePrefs.getState();
  prefs.setTheme(flipTheme(prefs.theme));
}

/** A new page where you are: in the project of the page or the project's view that is open, else the library. */
export function newPageHere(): void {
  const { place, notes, newPage } = workspace();
  const here = projectOfView(place, notes) ?? (place.view === "page" ? notes.find((n) => n.path === place.path) : undefined);
  newPage({ project: here?.project ?? null });
}

export { captureCard };

/** The page editor's keys for the shortcut sheet, by section. They are the
 * editor's own and not configurable. */
export const EDITOR_SHORTCUTS: { title: string; rows: [string, string][] }[] = [
  {
    title: "Writing",
    rows: [
      ["Ctrl+B / I / U", "Bold, italic, underline"],
      ["Ctrl+Shift+S", "Strikethrough"],
      ["Ctrl+E", "Inline code"],
      ["Ctrl+K (text selected)", "Link"],
      ["Alt+F10 (text selected)", "Go to the text's buttons"],
      ["Ctrl+Shift+H", "Highlight with the last colour"],
      ["[[ or @", "Link a page or a day"],
      ["Alt+Enter", "Open the link at the cursor"],
      ["/", "Insert any block"],
      ["Ctrl+F", "Find in the page"],
      ["Ctrl+Alt+F", "Find and replace"],
      ["Ctrl+Shift+V", "Paste the words alone"],
      ["Esc, then Tab", "Leave the text"],
    ],
  },
  {
    title: "Blocks",
    rows: [
      ["Ctrl+Alt+0", "Text"],
      ["Ctrl+Alt+1 / 2 / 3", "Headings"],
      ["Ctrl+Alt+4", "To-do"],
      ["Ctrl+Alt+5 / 6", "Bulleted / numbered list"],
      ["Ctrl+Alt+7", "Toggle"],
      ["Ctrl+Alt+8", "Code"],
      ["Ctrl+D", "Duplicate"],
      ["Ctrl+Shift+↑ / ↓", "Move up / down"],
      ["Ctrl+Enter", "Tick a to-do, open a toggle"],
      ["Esc, then ↑ / ↓", "Select blocks"],
      ["Esc, then Shift+↑ / ↓", "Select several blocks"],
      ["Ctrl+Alt+T", "Group blocks into a toggle"],
      ["Ctrl+Shift+M", "In a talk: say the block, or show it"],
      ["Ctrl+Alt+K", "Copy link to the block"],
      ["Alt+Shift+← / →", "Put the block into the column on the left / right, or beside the block above"],
      ["Ctrl+/", "Turn into, colour, delete"],
    ],
  },
  {
    title: "Typing",
    rows: [
      ["# ## ### + space", "Headings"],
      ["- or 1. + space", "Lists"],
      ["[] or [x] + space", "To-do, open or done"],
      ["> + space", "Toggle"],
      ['" + space', "Quote"],
      ["---", "Divider"],
      ["```", "Code block"],
      ["==words==", "Highlight"],
      ["-> <- <-> =>", "→ ← ↔ ⇒"],
    ],
  },
  {
    title: "Chat",
    rows: [
      ["Esc", "Stop the running answer (message box empty or not in use)"],
      ["↑ (empty message box)", "Change your last question"],
    ],
  },
];
