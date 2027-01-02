// The page menu ("Page options" in the top bar): what it offers, in order. The
// link and where to open the page, the style controls (font, size, width), what
// can be added at its top, what is done to the page, then the submenus View,
// Present & export and Project, and Ask AI. Move to Trash stays in view at the
// foot while the rest scrolls. Every row has a palette command (PALETTE_IDS).

import { said } from "../lib/said";
import { canReadAloud } from "../features/aloud/local-voices";
import { readAloud } from "../features/aloud/registry";
import { askAboutPage } from "../features/chat/ask-page";
import { closeAiPanel, openAiPanel, panelKey } from "../features/chat/panels/state";
import { foldAllSections } from "../features/pages/editor/sections/registry";
import { presentThisPage, sectionsToDeck, showSmartSide, toggleSmartLayout, toggleSmartPage } from "../features/pages/present/actions";
import { hiddenItem } from "../features/hidden-from-ai/switch";
import { designRow, homeRow } from "../features/home/own-home-menu";
import { askToExportPage } from "../features/projects/export/request";
import { hasSkillTag, toggleSkill } from "../features/skills/page";
import { movePageToTrash } from "../features/projects/trash/request";
import { wholeProjectItem } from "../features/projects/whole-menu";
import { canBeTalk, toggleTalk } from "../features/talk/state";
import { smartAvailable } from "../features/smart/availability";
import { publishItem } from "../features/publish/request";
import { editorKeys } from "../features/shortcuts/editor-keys";
import { keyHint } from "../features/shortcuts/store";
import { saveAsTemplate } from "../features/templates/kits";
import { linkFor } from "../features/workspace/links";
import { titleOf } from "../features/workspace/names";
import { openInOwnWindow } from "../features/workspace/own-window";
import { addPageIn } from "../features/workspace/page/add-page";
import { addAtTop, hasTop } from "../features/workspace/page/at-top";
import { canHoldPages } from "../features/workspace/page/new-page-home";
import { copyAsMarkdown, showInFolder } from "../features/workspace/page/page-file";
import { setLocked } from "../features/workspace/page/page-lock";
import { foldKey, foldProperties, hasProperties, isFolded, propertyCount } from "../features/workspace/page/properties-fold";
import { usePrefs } from "../features/workspace/prefs";
import { reloadLists } from "../features/workspace/reload";
import { useWorkspace } from "../features/workspace/store";
import { goesInside, movable } from "../features/workspace/tree";
import { inTauri } from "../lib/api";
import { useShell } from "../lib/store";
import type { NoteMeta } from "../lib/vault/types";
import { pageMenuItems } from "../plugins/contributions";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icons";
import type { MenuEntry, MenuItem } from "./menu-types";
import { languageRows } from "./page-language";
import { opensEntry } from "./PageOpens";
import { PageStyle } from "./PageStyle";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export interface PageMenuState {
  note: NoteMeta;
  /** The page draws its sections as cards (`layout: sections`). */
  smart: boolean;
  /** The page is a smart page (`layout: smart`). */
  smartPage?: boolean;
  /** The page is a talk (`layout: talk`), with its slides beside it. */
  talk?: boolean;
  /** The language the page says it is in; undefined for a page that is not open. */
  language?: string | null;
  hasMap: boolean;
  sourceOpen: boolean;
  /** The page's own AI panel is open. */
  aiOpen?: boolean;
  /** Whether the page can be folded into sections (arrives with the fold feature; today always true). */
  foldable?: boolean;
}

/** The palette command each row has, by the row's label. */
export const PALETTE_IDS: Record<string, string> = {
  "Copy link": "copy-link",
  "New tab": "new-tab",
  "Split view": "split",
  "Side peek": "peek-page",
  "Own window": "own-window",
  "Always open in": "page-opens",
  "Pages inside open in": "page-opens",
  "Publish to the web…": "publish",
  "Published on the web…": "publish",
  Icon: "add-icon",
  Cover: "add-cover",
  Property: "add-property",
  Tag: "add-tag",
  "Sub-page": "add-sub-page",
  Duplicate: "duplicate",
  "Move to…": "move",
  "Merge into…": "merge-page",
  "Save as template": "save-template",
  "Use as Home": "home-page",
  "Back to the usual Home": "home-page",
  "Ask AI to design Home": "home-design",
  "Lock for agents": "lock-page",
  "Unlock for agents": "lock-page",
  "Hide from AI": "hide-from-ai",
  "Show to AI": "hide-from-ai",
  "Show to AI anyway": "hide-from-ai",
  "Show Markdown file": "markdown",
  "Hide Markdown file": "markdown",
  // The sections layout keeps its old command id, so keys a person set for it still work.
  "Sections layout": "smart-layout",
  "Smart layout": "smart-page-layout",
  "Write this page as a talk": "talk-page",
  "Show as a plain page": "talk-page",
  "Turn into smart page…": "smart-turn-into",
  "Edit code": "smart-edit-code",
  "Back to a normal page": "smart-back",
  "Save as smart template": "smart-save-template",
  "Export as HTML file": "smart-export-html",
  "Focus mode": "focus",
  "Fold all sections": "fold-sections",
  "Unfold all sections": "unfold-sections",
  "Fold properties": "fold-properties",
  "Unfold properties": "unfold-properties",
  "Tint what agents wrote": "agent-tint",
  "Mind map from this page": "page-mind-map",
  "Open mind map": "page-mind-map",
  "Present this page": "present-page",
  "Turn sections into a deck": "sections-deck",
  "Make a talk from pages…": "project-talk",
  "Copy as Markdown": "copy-markdown",
  "Export…": "export-page",
  "Print or save as PDF": "print",
  "Show in folder": "reveal-page",
  "Template for new pages…": "project-template",
  "Change the template for new pages…": "project-template",
  "New pages start blank": "project-template",
  "Save as a setup…": "save-project-setup",
  "Tidy this project…": "project-tidy",
  "Organise with AI…": "project-organise",
  "Use the vault's choice": "project-smart-vault",
  "On in this project": "project-smart-on",
  "Off in this project": "project-smart-off",
  "Export project…": "export-project",
  "Hide project home": "project-home",
  "Show project home": "project-home",
  "Ask AI about this page": "ask-page",
  "AI panel beside this page": "ai-panel",
  "Read this page aloud": "read-page-aloud",
  "Use as an AI skill": "page-skill",
  "Stop using as a skill": "page-skill",
  "Move to Trash": "trash-page",
};

/** Has the assistant follow this page, or no longer; the skills' code loads when it is used. */
function skillItem(note: NoteMeta): MenuItem {
  const skill = hasSkillTag(note);
  return { label: skill ? "Stop using as a skill" : "Use as an AI skill", icon: icon("wand"), onSelect: () => toggleSkill(note) };
}

const smartFlows = () => import("../features/smart/author/flows");

/** The rows that make or change a smart page, loaded when used: start one from a starter, or edit, keep and go back. */
function smartRows(note: NoteMeta, smartPage: boolean, available: boolean): MenuItem[] {
  // Smart pages off for this page's project (else the vault): nothing starts one, and the code is not edited; a smart page can still go back to a normal page.
  if (!smartPage) {
    return available ? [{ label: "Turn into smart page…", icon: icon("code"), onSelect: () => void import("../features/smart/author/starter-picker").then((m) => m.chooseStarter({ turnInto: note.path })) }] : [];
  }
  const back = { label: "Back to a normal page", icon: icon("undo"), onSelect: () => toggleSmartPage(note) };
  if (!available) return [back];
  return [{ label: "Edit code", icon: icon("code"), onSelect: () => showSmartSide(note, "code") }, back, { label: "Save as smart template", icon: icon("template"), onSelect: () => void smartFlows().then((m) => m.saveSmartTemplate(note.path, note.title)) }];
}

/** Folds or unfolds every section of `note`, saying how to make some when it has none. */
export function foldSections(folded: boolean, note: NoteMeta): void {
  if (foldAllSections(folded, note.id || note.path) === 0) useWorkspace.getState().toast("This page has no sections yet: a line of --- starts one.");
}

/** Asks which page `note` goes into, and merges it (loaded when used). */
export const mergePage = (note: NoteMeta): Promise<unknown> => import("../features/workspace/page/merge-pages").then((m) => m.mergePages([note.path]));

/** Opens the page's mind map, making it only when it has none. */
export async function mapPage(note: NoteMeta): Promise<void> {
  const { client, openPath, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    // The mind map's code loads when a map is asked for, not with the first window.
    const { findOrMakeMap } = await import("../features/boards/page-map");
    const { path, created } = await findOrMakeMap(client, note);
    await reloadLists();
    openPath(path);
    if (created) toast(`Made “${note.title} map”: Tab on a branch grows it`);
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
  }
}

/** The rows with the key of the command each one shares, so the person's own keys show at the right. */
function withKeys(entries: MenuEntry[]): MenuEntry[] {
  return entries.map((entry) => {
    if (entry !== "divider" && "foot" in entry) return { foot: withKeys(entry.foot) as MenuItem[] };
    if (entry === "divider" || !("label" in entry)) return entry;
    // A list with a command of its own opens as a whole: its rows are that command's choices.
    if ("submenu" in entry && PALETTE_IDS[entry.label]) return entry;
    if ("submenu" in entry) return { ...entry, submenu: withKeys(entry.submenu) };
    const command = PALETTE_IDS[entry.label];
    return command && !entry.hint && !entry.command ? { ...entry, command } : entry;
  });
}

/** The page menu's rows for `state`. */
export function pageMenuEntries(state: PageMenuState): MenuEntry[] {
  return withKeys(rowsOf(state));
}

function rowsOf(state: PageMenuState): MenuEntry[] {
  const { note, smart, smartPage = false, talk = false, language, hasMap, sourceOpen, aiOpen = false, foldable = true } = state;
  const ws = () => useWorkspace.getState();
  const shell = useShell.getState();
  const own = movable(note);
  // Smart pages are on for this page's project (else the vault's plugin).
  const smartOn = smartAvailable(note.project);
  const { propsFold, propsFolded: chosen, agentTint } = usePrefs.getState();
  const propsFolded = isFolded(propsFold, chosen[foldKey(note)], propertyCount(note));

  const view: MenuEntry[] = [
    { label: sourceOpen ? "Hide Markdown file" : "Show Markdown file", icon: icon("code"), onSelect: shell.toggleSource },
    ...(canBeTalk(note) && !smartPage ? [{ label: talk ? "Show as a plain page" : "Write this page as a talk", icon: icon(talk ? "page" : "present"), onSelect: () => toggleTalk(note) }] : []),
    { label: "Sections layout", checked: smart, onSelect: () => toggleSmartLayout(note) },
    ...(smartOn || smartPage ? [{ label: "Smart layout", checked: smartPage, onSelect: () => toggleSmartPage(note) }] : []),
    ...smartRows(note, smartPage, smartOn),
    { label: "Focus mode", icon: icon("expand"), hint: keyHint("focus"), onSelect: shell.toggleFocus },
    ...(foldable
      ? [
          { label: "Fold all sections", icon: icon("fold"), onSelect: () => foldSections(true, note) },
          { label: "Unfold all sections", icon: icon("chevrons-up-down"), onSelect: () => foldSections(false, note) },
        ]
      : []),
    ...(hasProperties(note)
      ? [
          propsFolded
            ? { label: "Unfold properties", icon: icon("chevrons-up-down"), hint: keyHint("toggle-properties"), onSelect: () => foldProperties(note, false) }
            : { label: "Fold properties", icon: icon("fold"), hint: keyHint("toggle-properties"), onSelect: () => foldProperties(note, true) },
        ]
      : []),
    { label: hasMap ? "Open mind map" : "Mind map from this page", icon: icon("board"), onSelect: () => void mapPage(note) },
    ...languageRows(note.path, language, icon("globe")),
    // Off unless turned on: pages then tint what an agent wrote today, with Keep and Undo on hover.
    { label: "Tint what agents wrote", icon: icon("agent"), checked: agentTint, onSelect: () => usePrefs.getState().set({ agentTint: !agentTint }) },
  ];

  const present: MenuEntry[] = [
    { label: "Present this page", icon: icon("present"), onSelect: () => presentThisPage(note) },
    { label: "Turn sections into a deck", icon: icon("template"), onSelect: () => sectionsToDeck(note) },
    // Plugins (Send to LaTeX, ...) add their rows here when they are on.
    ...pageMenuItems(),
    { label: "Copy as Markdown", icon: icon("copy"), onSelect: () => void copyAsMarkdown(note) },
    { label: "Export…", icon: icon("upload"), onSelect: () => askToExportPage(note.path) },
    { label: "Print or save as PDF", icon: icon("print"), onSelect: () => askToExportPage(note.path, "pdf") },
    ...(smartPage && smartOn ? [{ label: "Export as HTML file", icon: icon("download"), onSelect: () => void smartFlows().then((m) => m.exportSmartHtml(note.path, note.title)) }] : []),
    ...(inTauri() ? [{ label: "Show in folder", icon: icon("folder"), onSelect: () => void showInFolder(note.path) }] : []),
  ];

  const pageRows: MenuItem[] = [
    ...(own ? [{ label: "Duplicate", icon: icon("copy"), onSelect: () => void ws().duplicate(note.path) }] : []),
    ...(goesInside(note) ? [{ label: "Move to…", icon: icon("move-to"), onSelect: () => shell.setMoving(note.path) }] : []),
    ...(own
      ? [
          // A smart page is its code: another page's text has no place in it, nor it in another page.
          ...(smartPage ? [] : [{ label: "Merge into…", icon: icon("layers"), onSelect: () => void mergePage(note) }]),
          { label: "Save as template", icon: icon("template"), onSelect: () => void saveAsTemplate(note.path, titleOf(note)).then((name) => name && shell.openGallery({ select: name })) },
        ]
      : []),
    ...homeRow(note),
    { label: note.locked ? "Unlock for agents" : "Lock for agents", icon: icon("agent"), onSelect: () => void setLocked(note, !note.locked) },
    hiddenItem(note.path, titleOf(note)),
  ];

  // What is there already is changed where it stands.
  const adds: MenuEntry[] = [
    ...(note.icon ? [] : [{ label: "Icon", icon: icon("smile"), onSelect: () => addAtTop(note.path, "icon") }]),
    ...(note.cover ? [] : [{ label: "Cover", icon: icon("image"), onSelect: () => addAtTop(note.path, "cover") }]),
    { label: "Property", icon: icon("list-plus"), onSelect: () => addAtTop(note.path, "property") },
    { label: "Tag", icon: icon("tag"), onSelect: () => addAtTop(note.path, "tag") },
    ...(canHoldPages(note) ? ["divider" as const, { label: "Sub-page", icon: icon("page-plus"), onSelect: () => addPageIn(note) }] : []),
  ];

  const opens: MenuEntry[] = [
    { label: "New tab", icon: icon("external"), hint: editorKeys("Ctrl+click"), onSelect: () => ws().openPath(note.path, "tab") },
    { label: "Split view", icon: icon("split"), hint: keyHint("split"), onSelect: () => ws().splitRight() },
    { label: "Side peek", icon: icon("peek-side"), onSelect: () => ws().openPath(note.path, "peek-side") },
    ...(smartPage ? [] : [{ label: "Own window", icon: icon("monitor"), onSelect: () => void openInOwnWindow(note.path) }]),
  ];

  return [
    { label: "Copy link", icon: icon("link"), hint: "[[ ]]", onSelect: () => void navigator.clipboard?.writeText(linkFor(note, ws().notes)).then(() => ws().toast("Copied the link"), said("Could not copy the link")) },
    { label: "Open in", icon: icon("layout"), submenu: opens },
    opensEntry(note),
    publishItem(note, icon("globe")),
    "divider",
    { id: "style", custom: <PageStyle path={note.path} /> },
    ...(hasTop(note) ? [{ label: "Add", icon: icon("plus"), submenu: adds }] : []),
    ...pageRows,
    "divider",
    { label: "View", icon: icon("code"), submenu: view },
    { label: "Present & export", icon: icon("present"), submenu: present },
    ...(note.kind === "project" ? [wholeProjectItem(note)] : []),
    "divider",
    ...designRow(note),
    { label: "Ask AI about this page", icon: icon("sparkle"), hint: keyHint("chat-dock"), onSelect: () => void askAboutPage(note) },
    // A chat of this page's own, for who works on several pages at once.
    { label: "AI panel beside this page", icon: icon("panel"), checked: aiOpen, onSelect: () => void (aiOpen ? closeAiPanel(panelKey(note)) : openAiPanel(note)) },
    ...(canReadAloud() ? [{ label: "Read this page aloud", icon: icon("aloud"), onSelect: () => readAloud("start") }] : []),
    ...(own ? [skillItem(note)] : []),
    { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => movePageToTrash(note) }] },
  ];
}
