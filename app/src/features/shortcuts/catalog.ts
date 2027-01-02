// The commands keys can run, in the order Settings and the shortcut sheet
// list them.

import { allCommands } from "../workspace/overlays/commands";

/** Commands only keys run; the palette has no row for them. */
const KEY_ONLY: Record<string, string> = {
  palette: "Search and commands",
  undo: "Undo the last thing done",
  redo: "Do it again",
  "next-part": "Go to the next part of the window",
  "prev-part": "Go to the previous part of the window",
  "next-tab": "Next tab",
  "prev-tab": "Previous tab",
  "toggle-properties": "Fold or unfold this page's properties",
  "suggestion-keep": "Keep the suggested change in view",
  "suggestion-undo": "Undo the suggested change in view",
  "peek-next": "Next page in the peek",
  "peek-prev": "Previous page in the peek",
};

export const KEY_SECTIONS: { title: string; ids: string[] }[] = [
  {
    title: "Anywhere",
    ids: ["palette", "new-page", "new-card", "journal", "prev-day", "next-day", "search", "chat-dock", "chat-add-selection", "chat-focus", "chat-copy-answer", "back", "forward", "last-typed", "sidebar", "panel", "page-history", "focus", "theme", "zoom-in", "zoom-out", "zoom-reset", "save", "peek-next", "peek-prev", "undo", "redo", "next-part", "prev-part", "letters", "notices", "shortcuts", "quit"],
  },
  { title: "Tabs and panes", ids: ["new-tab", "close-tab", "reopen-tab", "pin-tab", "next-tab", "prev-tab", "tab-left", "tab-right", "tab-across", "close-pane", "tab-sets", "split", "open-right", "stack", "stack-page", "own-window"] },
  { title: "Go to", ids: ["home", "inbox", "captures", "journal-page", "projects", "library", "animations", "tasks", "calendar", "tags", "collections", "boards", "slides", "diagrams", "highlights", "references", "triage", "review-daily", "review-weekly", "skills", "graph", "graph-page", "project-overview", "project-panel", "project-side", "project-full", "project-journal", "browser", "browser-address", "chat", "automations", "agents", "history", "review", "published", "trash", "settings"] },
  { title: "Make and change", ids: ["templates", "form", "kits", "new-project", "project-layout", "home-edit", "home-design", "home-page", "new-studio", "new-collection", "new-automation", "new-tag", "new-chat", "new-board", "new-deck", "write-talk", "slide-numbers-off", "new-diagram", "browser-capture-page", "browser-capture-selection", "browser-save-paper", "extension-pair", "calendar-subscribe", "import-pdf", "import-notes", "export-page", "export-project", "publish", "save-project-setup", "setup-skills", "new-skill", "ready-skills", "kept-words", "backup-setup", "backup-now", "backup-latest", "backup-github", "clashes", "rename-page", "add-icon", "add-cover", "add-property", "add-tag", "add-sub-page", "rename-tag", "lock-page", "hide-from-ai", "page-skill", "move", "merge-page", "move-up", "move-down", "duplicate", "favourite-page", "pin-page", "sidebar-cards", "copy-link", "copy-markdown", "read-aloud", "read-page-aloud", "reveal-page", "trash-page", "trash-project", "replace-many", "markdown", "full-width", "wide-pages", "agent-tint", "status-bar", "one-tab", "sidebar-density", "content-density", "print", "fold-sections", "unfold-sections", "toggle-properties", "fold-properties", "unfold-properties", "fold-properties-all", "present-page", "smart-layout", "smart-page-layout", "smart-page-flip", "smart-page-history", "smart-new", "smart-turn-into", "smart-back", "smart-edit-code", "smart-save-template", "smart-export-html", "smart-improve", "smart-fix-errors", "smart-present", "talk-page", "sections-deck", "peek-page", "open-link", "page-opens", "save-template", "page-mind-map", "ask-page", "ai-panel", "project-home", "project-tidy", "project-organise", "project-talk", "project-template", "project-smart-vault", "project-smart-on", "project-smart-off", "page-comments", "comment-here", "next-comment", "prev-comment", "highlight-selection", "open-highlight", "add-paper", "insert-citation", "compare-papers", "maths-commands"] },
  { title: "Whiteboards", ids: ["board-focus", "board-present", "board-rename", "board-duplicate", "board-connect", "board-outline", "board-minimap", "board-double-click"] },
  { title: "Agents", ids: ["suggestion-keep", "suggestion-undo", "agents-settings", "agents-review", "agents-balanced", "agents-autonomous", "agents-today", "running-chats", "terminal", "new-terminal", "terminal-beside", "start-claude-code", "start-codex", "terminal-find", "terminal-clear", "terminal-copy"] },
];

/** Whether there is such a command now: those of a plugin that is off are not there, and have no name to show. */
export const isCommand = (id: string): boolean => id in KEY_ONLY || allCommands().some((c) => c.id === id);

/** A command's name as the palette shows it. */
export function commandLabel(id: string): string {
  return KEY_ONLY[id] ?? allCommands().find((c) => c.id === id)?.label ?? id;
}

export { editorKeys } from "./editor-keys";
