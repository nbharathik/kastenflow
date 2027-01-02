// Palette commands for the page open in the focused pane, so every page
// action the menus offer is a keystroke away too: trash, rename, lock for
// agents, favourite, copy its link or its Markdown, show its file, pin its
// tab, and a new project.

import { inTauri } from "../../../lib/api";
import { useShell } from "../../../lib/store";
import type { NoteMeta } from "../../../lib/vault/types";
import { mapPage, mergePage } from "../../../shell/page-menu";
import { askPageOpens } from "../../../shell/PageOpens";
import { canReadAloud } from "../../aloud/local-voices";
import { readAloud } from "../../aloud/registry";
import { askAboutPage } from "../../chat/ask-page";
import { openAiPanel } from "../../chat/panels/state";
import { hiddenItem } from "../../hidden-from-ai/switch";
import { switchHome } from "../../home/own-home-menu";
import { homeItem, templateItems } from "../../projects/home-menu";
import { currentProject } from "../../projects/overview/open";
import { organiseWithAi, projectInFront, tidyProject } from "../../organise/menu";
import { askToPublish } from "../../publish/request";
import { movePageToTrash } from "../../projects/trash/request";
import { toggleSkill } from "../../skills/page";
import { saveAsTemplate } from "../../templates/kits";
import { titleOf } from "../names";
import { highlightSelection, openHighlightHere } from "../../annotations/highlight-registry";
import { commentHere, goToComment } from "../../pages/comments/comment-registry";
import { openComments } from "../../panel/panel-store";
import { linkHere } from "../../pages/editor/blocks/link-here";
import { pageKeyOf, presentThisPage, sectionsToDeck, showSmartSide, talkFromProject, toggleSmartLayout, toggleSmartPage } from "../../pages/present/actions";
import { canBeTalk, toggleTalk } from "../../talk/state";
import { setProjectSmart, smartAvailable } from "../../smart/availability";
import { smartSideOf } from "../../smart/use-smart-side";
import { linkFor } from "../links";
import { pageFor } from "../page/open-page";
import { copyAsMarkdown, showInFolder } from "../page/page-file";
import { usePageLayouts } from "../page/page-layout";
import { setLocked } from "../page/page-lock";
import { foldEveryPage, foldProperties } from "../page/properties-fold";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { focusedPane, activeTab } from "../tabs";
import { movable } from "../tree";
import { firstVisible } from "../../../shell/visible-dom";
import type { Command } from "./commands";
import { outOfFocusMode } from "./window-actions";
import { openNote } from "./needs";
import { TOP_COMMANDS } from "./top-commands";

const workspace = () => useWorkspace.getState();

/** A project's own choice for smart pages, as the palette offers it for the project page that is open. */
const PROJECT_SMART = [
  ["vault", "Smart pages in this project: use the vault's choice"],
  ["on", "Smart pages in this project: on"],
  ["off", "Smart pages in this project: off"],
] as const;

export { openNote };

export const SMART_OFF = "Smart pages are off here. Settings → Plugins turns them on";

/** The page open in the focused pane when it is a smart page. */
export function smartNote(): NoteMeta | undefined {
  const note = openNote();
  const session = note ? pageFor(note.path) : undefined;
  return note && session && usePageLayouts.getState().of.get(session)?.layout === "smart" ? note : undefined;
}

/** Puts the caret in the focused page's title, selected, to type a new one. */
function renameOpenPage(): void {
  const field = firstVisible<HTMLTextAreaElement>(".kasten-pane.is-focused .kasten-page-title") ?? firstVisible<HTMLTextAreaElement>(".kasten-page-title");
  if (!field) return workspace().toast("This page shows no title to type in here. Its row in the sidebar renames it with F2");
  if (field.readOnly) return workspace().toast(openNote()?.kind === "journal" ? "A journal day is called by its date" : "This page's title cannot be changed here");
  field.focus();
  field.select();
}

export const PAGE_COMMANDS: Command[] = [
  {
    id: "trash-page",
    label: "Move this page to Trash",
    words: "delete remove bin",
    needs: "movable",
    run: () => {
      const note = openNote();
      if (note) movePageToTrash(note);
    },
  },
  {
    id: "publish",
    label: "Publish this page to the web…",
    words: "share public link website online site blog",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) askToPublish(note);
    },
  },
  { id: "rename-page", label: "Rename this page", words: "title name", needs: "page", run: renameOpenPage },
  ...TOP_COMMANDS,
  {
    id: "lock-page",
    label: "Lock or unlock this page for agents",
    words: "read-only protect ai agent guard",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) void setLocked(note, !note.locked);
    },
  },
  {
    id: "page-skill",
    label: "Use this page as an AI skill, or stop",
    words: "skill style memory assistant agent instructions follow",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note && movable(note)) toggleSkill(note);
    },
  },
  {
    id: "home-page",
    label: "Use this page as Home, or go back to the usual Home",
    words: "start page own dashboard customize",
    needs: "page",
    when: () => openNote()?.kind === "page",
    why: "Home can be any page, but not a project's page, a card or a day",
    run: () => {
      const note = openNote();
      if (note) switchHome(note);
    },
  },
  {
    id: "hide-from-ai",
    label: "Hide this page from AI, or show it",
    words: "private secret hidden show agent chat assistant privacy",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) hiddenItem(note.path, titleOf(note)).onSelect();
    },
  },
  {
    id: "favourite-page",
    label: "Add to or remove from Favourites",
    words: "star favorite bookmark pin",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) usePrefs.getState().toggleFavourite(note.path);
    },
  },
  {
    id: "copy-link",
    label: "Copy link to this page",
    words: "wiki link [[ reference",
    needs: "page",
    run: () => {
      const note = openNote();
      if (!note) return;
      void navigator.clipboard?.writeText(linkFor(note, workspace().notes)).then(() => workspace().toast("Copied the link"));
    },
  },
  {
    id: "read-aloud",
    label: "Read aloud from here",
    words: "speak voice listen hear text to speech tts selection caret accessibility",
    needs: "page",
    when: canReadAloud,
    run: () => readAloud("here"),
  },
  {
    id: "read-page-aloud",
    label: "Read this page aloud",
    words: "speak voice listen hear text to speech tts whole accessibility",
    needs: "page",
    when: canReadAloud,
    run: () => readAloud("start"),
  },
  {
    id: "copy-markdown",
    label: "Copy this page as Markdown",
    words: "export clipboard text md",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) void copyAsMarkdown(note);
    },
  },
  {
    id: "reveal-page",
    label: "Show this page's file in its folder",
    words: "reveal finder explorer file manager open folder",
    needs: "page",
    when: inTauri,
    why: "Only the desktop app can show a file in its folder",
    run: () => {
      const note = openNote();
      void showInFolder(note?.path);
    },
  },
  {
    id: "pin-tab",
    label: "Pin or unpin this tab",
    words: "keep tab",
    run: () => {
      const pane = focusedPane(workspace().layout);
      workspace().togglePin(pane.id, activeTab(pane).id);
    },
  },
  { id: "new-project", label: "New project…", words: "create add project", run: () => useShell.getState().nameProject(true) },
  {
    id: "present-page",
    label: "Present this page",
    words: "slides talk fullscreen sections show slideshow",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) presentThisPage(note);
    },
  },
  {
    // Keeps its id (keys set for it still work); the words "Smart layout" now belong to smart pages.
    id: "smart-layout",
    label: "Sections layout for this page",
    words: "sections cards slides frames outline strip toggle on off",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) toggleSmartLayout(note);
    },
  },
  {
    id: "smart-page-layout",
    label: "Smart layout for this page",
    words: "smart page interactive live view app tracker dashboard toggle on off",
    needs: "page",
    when: () => smartAvailable(openNote()?.project),
    why: SMART_OFF,
    run: () => {
      const note = openNote();
      if (note) toggleSmartPage(note);
    },
  },
  {
    id: "smart-page-flip",
    label: "Smart page: switch between the smart view and the notes",
    words: "smart page notes markdown view flip",
    needs: "page",
    when: () => smartNote() !== undefined && smartAvailable(openNote()?.project),
    why: "Only a smart page has this",
    run: () => {
      const note = openNote();
      if (note) showSmartSide(note, smartSideOf(pageKeyOf(note)) === "notes" ? "smart" : "notes");
    },
  },
  {
    id: "smart-page-history",
    label: "Smart page: history of its code",
    words: "smart page versions restore earlier code diff changes",
    needs: "page",
    when: () => smartNote() !== undefined && smartAvailable(openNote()?.project),
    why: "Only a smart page has this",
    run: () => {
      const note = openNote();
      if (note) showSmartSide(note, "history");
    },
  },
  {
    id: "talk-page",
    label: "Write this page as a talk, or show it as a plain page",
    words: "talk slides beside presentation speak notes toggle on off",
    needs: "page",
    when: () => {
      const note = openNote();
      return note !== undefined && canBeTalk(note);
    },
    why: "This page cannot be a talk",
    run: () => {
      const note = openNote();
      if (note && canBeTalk(note)) toggleTalk(note);
    },
  },
  {
    id: "sections-deck",
    label: "Turn this page's sections into a deck",
    words: "slides presentation storyboard divider cut make create",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) sectionsToDeck(note);
    },
  },
  {
    id: "peek-page",
    label: "Open this page in a side peek",
    words: "preview beside glance",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) workspace().openPath(note.path, "peek-side");
    },
  },
  { id: "open-link", label: "Open the link here", words: "follow go to page web address cursor", when: () => linkHere() !== null, why: "Put the cursor in a link first", run: () => void linkHere()?.open() },
  {
    id: "save-template",
    label: "Save this page as a template",
    words: "gallery reuse starter",
    needs: "movable",
    run: () => {
      const note = openNote();
      if (note && movable(note)) void saveAsTemplate(note.path, titleOf(note)).then((name) => name && useShell.getState().openGallery({ select: name }));
    },
  },
  {
    id: "merge-page",
    label: "Merge this page into…",
    words: "join combine append put together another page",
    needs: "movable",
    run: () => {
      const note = openNote();
      if (note) void mergePage(note);
    },
  },
  {
    id: "page-mind-map",
    label: "Mind map from this page",
    words: "board outline branches open",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) void mapPage(note);
    },
  },
  {
    id: "ask-page",
    label: "Ask AI about this page",
    words: "chat assistant claude question",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) void askAboutPage(note);
    },
  },
  {
    id: "ai-panel",
    label: "Open an AI panel for this page",
    words: "ai assistant chat claude ask side panel beside several at once",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) openAiPanel(note);
    },
  },
  {
    id: "page-opens",
    label: "Choose where this page opens…",
    words: "opens in links sub-pages click new tab side center peek stack right full page same as above project inside where",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) askPageOpens(note.path);
    },
  },
  {
    id: "project-tidy",
    label: "Tidy this project…",
    words: "clean up duplicates broken links empty pages untitled organise order without ai",
    when: () => projectInFront() !== undefined,
    why: "Open a project or one of its pages first",
    run: () => {
      const project = projectInFront();
      if (project) tidyProject(project);
    },
  },
  {
    id: "project-organise",
    label: "Organise this project with AI…",
    words: "plan sort tidy merge move rename nest restructure assistant claude",
    when: () => projectInFront() !== undefined,
    why: "Open a project or one of its pages first",
    run: () => {
      const project = projectInFront();
      if (project) void organiseWithAi(project);
    },
  },
  {
    id: "project-talk",
    label: "Make a talk from pages of this project…",
    words: "slides presentation deck storyboard several sections",
    when: () => currentProject(workspace().place, workspace().notes) !== undefined,
    why: "Open a page of a project first",
    run: () => talkFromProject(),
  },
  {
    id: "project-home",
    label: "Show or hide this project's home",
    words: "project dashboard overview",
    needs: "project",
    run: () => {
      const note = openNote();
      if (note?.kind === "project") homeItem(note).onSelect();
    },
  },
  {
    id: "project-template",
    label: "Template for this project's new pages…",
    words: "project starter blank",
    needs: "project",
    run: () => {
      const note = openNote();
      if (note?.kind === "project") templateItems(note)[0]!.onSelect();
    },
  },
  ...PROJECT_SMART.map(([setting, label]): Command => ({
    id: `project-smart-${setting}`,
    label,
    words: "project smart pages plugin apps on off vault choice",
    needs: "project",
    when: inTauri,
    why: "Only the desktop app has smart pages by project",
    run: () => {
      const note = openNote();
      if (note?.project) void setProjectSmart(note.project, setting);
    },
  })),
  {
    id: "fold-properties",
    label: "Fold properties",
    words: "collapse hide tags properties page",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) foldProperties(note, true);
    },
  },
  {
    id: "unfold-properties",
    label: "Unfold properties",
    words: "expand show tags properties page",
    needs: "page",
    run: () => {
      const note = openNote();
      if (note) foldProperties(note, false);
    },
  },
  { id: "fold-properties-all", label: "Fold properties on every page", words: "collapse hide tags properties all pages", run: foldEveryPage },
  {
    id: "agent-tint",
    label: "Tint or untint what agents wrote today",
    words: "agent colour color highlight changed keep undo wash",
    run: () => {
      const agentTint = !usePrefs.getState().agentTint;
      usePrefs.getState().set({ agentTint });
      // Seldom to be seen at once: most pages have nothing an agent wrote today.
      workspace().toast(agentTint ? "What agents wrote today is tinted" : "What agents wrote is not tinted");
    },
  },
  {
    id: "page-comments",
    label: "Comments on this page",
    words: "comment review note feedback discuss resolve panel",
    needs: "page",
    run: () => {
      if (openNote()) outOfFocusMode(openComments);
    },
  },
  { id: "comment-here", label: "Comment on this", words: "comment selected words note remark annotate", needs: "page", run: commentHere },
  { id: "next-comment", label: "Next comment", words: "comment go jump after open", needs: "page", run: () => goToComment(1) },
  { id: "prev-comment", label: "Previous comment", words: "comment go jump before open", needs: "page", run: () => goToComment(-1) },
  {
    id: "highlight-selection",
    label: "Highlight the selected words",
    words: "mark web clip article quote colour color yellow green blue pink purple",
    needs: "page",
    run: () => {
      if (openNote()) void highlightSelection();
    },
  },
  {
    id: "open-highlight",
    label: "Open the highlight at the caret",
    words: "mark web clip comment colour color card link remove",
    needs: "page",
    run: () => {
      if (openNote()) openHighlightHere();
    },
  },
];
