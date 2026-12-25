// The groups of the Settings window, in the order the navigation lists them,
// and the parts each one has: what its cards are, and what a setting's id
// starts with. The settings themselves are in entries.ts.

import type { IconName } from "../../../../ui/Icon";

export type GroupId =
  | "appearance"
  | "pages"
  | "sidebar"
  | "slides"
  | "calendar"
  | "ai"
  | "agents"
  | "shortcuts"
  | "desktop"
  | "backup"
  | "vault"
  | "safety"
  | "browser"
  | "plugins"
  | "advanced"
  | "about";

/** What a setting belongs to, and what its id starts with. A group has one of these or a few, each a card with its name. */
export type PartId = Exclude<GroupId, "advanced"> | "home" | "boards" | "templates" | "search" | "history" | "extension" | "diagrams" | "latex" | "terminal";

export interface GroupInfo {
  id: GroupId;
  title: string;
  icon: IconName;
  /** One line under the title. */
  blurb: string;
  /** The longer explanation, behind the title's ? icon. */
  about?: string;
  /** Other names that open this group. */
  aliases?: readonly string[];
  /** A little room before it in the list: a new kind of thing begins. */
  apart?: true;
}

/** In the order people meet them. */
export const GROUPS: readonly GroupInfo[] = [
  { id: "appearance", title: "Appearance", icon: "palette", blurb: "Theme, colour, sizes and what makes reading easier", aliases: ["theme", "zoom", "easy to read", "accessibility"] },
  { id: "pages", title: "Pages", icon: "page", blurb: "How pages read, where they open and what new ones start from" },
  { id: "sidebar", title: "Sidebar and Home", icon: "sidebar", blurb: "What the sidebar lists and what Home shows" },
  { id: "slides", title: "Slides and whiteboards", icon: "present", blurb: "How decks and boards behave" },
  { id: "calendar", title: "Calendar", icon: "calendar", blurb: "Weeks, what days show, subscribed calendars", about: "What each day shows. A click on a day opens its journal; its + adds a to-do, a task, a note or a page on it." },
  { id: "ai", title: "AI", icon: "sparkle", blurb: "What chat and AI writing talk to, and how the chat behaves", aliases: ["ai and chat", "chat"], apart: true },
  {
    id: "agents",
    title: "AI agents",
    icon: "bot",
    blurb: "What agents may do, and connecting one",
    about: "Agents such as Claude Code work on your notes through KastenFlow's MCP server. Changes are recorded in history. Changes that meet a review rule wait for your decision.",
    aliases: ["mcp"],
  },
  { id: "shortcuts", title: "Keyboard shortcuts", icon: "keyboard", blurb: "Keys for every command", aliases: ["keys"], apart: true },
  { id: "desktop", title: "Quick note and notifications", icon: "zap", blurb: "Quick note from any app, the tray and notifications", aliases: ["tray", "quick capture", "notifications"] },
  {
    id: "backup",
    title: "Backup and sync",
    icon: "upload",
    blurb: "A copy of your notes somewhere safe, and on your other computers",
    about: "Backup keeps your notes safe and moves them to a new computer. It isn't live sync.",
    aliases: ["github", "sync", "restore"],
    apart: true,
  },
  { id: "vault", title: "Vault", icon: "folder", blurb: "Where your notes live, and bringing notes in or out", about: "Every page is a Markdown file in your vault folder. Nothing here changes your notes." },
  { id: "safety", title: "Privacy and safety", icon: "eye-off", blurb: "Your history, how the vault stands, and what leaves this computer", aliases: ["privacy", "history and backup"] },
  { id: "browser", title: "Browser", icon: "globe", blurb: "Web pages beside your notes, and capturing from Chrome or Edge", apart: true },
  { id: "plugins", title: "Plugins", icon: "plug", blurb: "Extra tools you can switch on", about: "Extra tools you can switch on, such as other kinds of files to open. Each is off until you turn it on." },
  { id: "advanced", title: "Advanced", icon: "sliders", blurb: "Speed and memory, and help when something does not work", aliases: ["troubleshooting"] },
  { id: "about", title: "About", icon: "info", blurb: "Version, updates and licences" },
];

export const groupById = (id: GroupId): GroupInfo => GROUPS.find((g) => g.id === id)!;

export interface PartInfo {
  group: GroupId;
  /** The name of its card, unless a setting names another. */
  title: string;
  /** Other names that open it. */
  aliases?: readonly string[];
}

/** The parts, each in the group where somebody would look for it. */
export const PARTS: Readonly<Record<PartId, PartInfo>> = {
  appearance: { group: "appearance", title: "Theme and sizes" },
  pages: { group: "pages", title: "Reading" },
  templates: { group: "pages", title: "Templates", aliases: ["starter kits"] },
  sidebar: { group: "sidebar", title: "Sidebar" },
  home: { group: "sidebar", title: "Home" },
  slides: { group: "slides", title: "Slides", aliases: ["decks"] },
  boards: { group: "slides", title: "Whiteboards", aliases: ["whiteboard"] },
  calendar: { group: "calendar", title: "Calendar", aliases: ["subscribed calendars"] },
  ai: { group: "ai", title: "AI providers", aliases: ["chatgpt", "providers"] },
  search: { group: "ai", title: "Search by meaning", aliases: ["meaning"] },
  agents: { group: "agents", title: "Changes agents make" },
  shortcuts: { group: "shortcuts", title: "Keyboard shortcuts" },
  desktop: { group: "desktop", title: "Quick note and notifications" },
  backup: { group: "backup", title: "Backup" },
  vault: { group: "vault", title: "Vault" },
  safety: { group: "safety", title: "What leaves this computer" },
  history: { group: "safety", title: "History" },
  browser: { group: "browser", title: "Browser" },
  extension: { group: "browser", title: "Browser extension" },
  plugins: { group: "plugins", title: "Plugins" },
  diagrams: { group: "plugins", title: "Diagrams" },
  latex: { group: "plugins", title: "LaTeX" },
  terminal: { group: "plugins", title: "Terminal", aliases: ["Claude Code", "Codex"] },
  about: { group: "about", title: "About" },
};

const isGroup = (id: string): id is GroupId => GROUPS.some((g) => g.id === id);

/** The group for what was kept or asked for, which may name a part that had a page of its own. */
export function groupOf(id: unknown): GroupId | null {
  if (typeof id !== "string") return null;
  return isGroup(id) ? id : (PARTS[id as PartId]?.group ?? null);
}
