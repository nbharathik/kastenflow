// What the slash menu and "Turn into" offer, in Notion's order and words, and
// how a typed query finds them. Pure data: slash.ts and block-menu.ts run them.

import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { TagViewKind } from "../../../../lib/vault/types";
import { slashItems as pluginSlash } from "../../../../plugins/contributions";
import type { AiAction, WriteAction } from "../../../chat/types";
import type { ProjectViewLink } from "../links";
import { nearWordStart } from "../../../workspace/overlays/match";
import { NOTION_COLORS, type NotionColor } from "../blocks/color";
import { WIDGET_CHOICES } from "../widgets/choices";

/** Blocks a text block can turn into. */
export type BlockKind = "text" | "h1" | "h2" | "h3" | "bullet" | "numbered" | "todo" | "toggle" | "quote" | "callout" | "code" | "math";
/** Blocks that are inserted rather than turned into. */
export type InsertKind = "divider" | "image" | "table" | "inline-equation";

export type ChoiceAction =
  | { type: "turn"; kind: BlockKind }
  | { type: "insert"; kind: InsertKind }
  | { type: "color"; mark: "text_color" | "bg_color"; color: NotionColor | null }
  /** Opens the link menu: to name a new sub-page, pick a page, pick a
   * whiteboard to embed, or pick or make a database (on a `view` of a kind). */
  | { type: "link"; mode: "page" | "link" | "embed" | "board" | "database"; view?: TagViewKind }
  /** Picks files from the computer and attaches them, as a paste does. */
  | { type: "files" }
  /** Asks the AI from the cursor. */
  | { type: "ai"; action: Exclude<WriteAction, "explain"> }
  /** Runs one of the AI actions on the page. */
  | { type: "ai-action"; action: AiAction }
  /** Opens the template gallery to fill the empty page. */
  | { type: "template" }
  /** Opens the menu of slide decks to show in the page, and a new one. */
  | { type: "deck" }
  /** Opens the menu of papers in the bibliography and writes `[@key]` for the one picked. */
  | { type: "cite" }
  /** Shows an animation in the page: one that is there, one asked for in words, or one written by hand. */
  | { type: "animation"; how: "pick" | "ask" | "write" }
  /** Opens the menu of smart blocks: the starters, the smart pages there are, and the gallery. */
  | { type: "smart-block" }
  /** Starts two sections and draws the page as slide-like cards (`layout: sections`). */
  | { type: "smart" }
  /** Puts blocks side by side: a columns block with this many columns. */
  | { type: "columns"; count: 2 | 3 }
  /** Puts an empty list of pages in the page, which asks which pages go in. */
  | { type: "pages-view" }
  /** Shows a view of the project the page is in. */
  | { type: "project-view"; value: string }
  /** Puts a small live block in the page (`open`: with its settings open), or opens the box to ask a model for one. */
  | { type: "widget"; source(): string; open?: boolean }
  | { type: "widget"; ask: true }
  /** Something a plugin adds: it runs when picked, with the typed "/…" already taken out, and where the caret is. */
  | { type: "plugin"; run(on?: SlashTarget): void };

/** Where a picked choice acts: the editor, its context and the caret's position. */
export interface SlashTarget {
  view: EditorView;
  ctx: Ctx;
  from: number;
}

export interface Choice {
  key: string;
  label: string;
  icon: string;
  iconClass?: string;
  /** The Markdown to type for it, or its key (`Mod+Alt+0`), shown on the right as in Notion. */
  hint?: string;
  description: string;
  keywords: string[];
  section: string;
  action: ChoiceAction;
  /** For a plugin's choice: listed right before the choice with this key (after all of them when absent or unknown), so typing finds it first. */
  before?: string;
}

const turn = (kind: BlockKind) => ({ type: "turn", kind }) as const;
const insert = (kind: InsertKind) => ({ type: "insert", kind }) as const;

const BASIC = "Basic blocks";
const MEDIA = "Media";
const ADVANCED = "Advanced";
const DATABASE = "Database";
const COLOUR = "Colour";
const AI = "AI";
const TEMPLATES = "Templates";

/** A database view in the page: pick a tag's, or make a new database. */
const dbView = (view: TagViewKind, label: string, icon: string, description: string, keywords: string[]): Choice => ({
  key: `${view}-view`,
  label,
  icon,
  description,
  keywords: [...keywords, "database", "view", "inline", "notes"],
  section: DATABASE,
  action: { type: "link", mode: "database", view },
});

export const BLOCK_CHOICES: Choice[] = [
  { key: "text", label: "Text", icon: "icon:text", hint: "Mod+Alt+0", description: "Just start writing with plain text.", keywords: ["paragraph", "plain", "p"], section: BASIC, action: turn("text") },
  { key: "h1", label: "Heading 1", icon: "icon:heading-1", hint: "#", description: "Big section heading.", keywords: ["h1", "title", "#"], section: BASIC, action: turn("h1") },
  { key: "h2", label: "Heading 2", icon: "icon:heading-2", hint: "##", description: "Medium section heading.", keywords: ["h2", "subtitle", "##"], section: BASIC, action: turn("h2") },
  { key: "h3", label: "Heading 3", icon: "icon:heading-3", hint: "###", description: "Small section heading.", keywords: ["h3", "###"], section: BASIC, action: turn("h3") },
  { key: "bullet", label: "Bulleted list", icon: "icon:list", hint: "-", description: "Create a simple bulleted list.", keywords: ["ul", "unordered", "bullets", "-"], section: BASIC, action: turn("bullet") },
  { key: "numbered", label: "Numbered list", icon: "icon:list-ordered", hint: "1.", description: "Create a list with numbering.", keywords: ["ol", "ordered", "numbers", "1."], section: BASIC, action: turn("numbered") },
  { key: "todo", label: "To-do list", icon: "icon:todo", hint: "[]", description: "Track tasks with a to-do list.", keywords: ["todo", "task", "checkbox", "check", "[]"], section: BASIC, action: turn("todo") },
  { key: "toggle", label: "Toggle list", icon: "icon:toggle", hint: ">", description: "Toggles can hide and show content inside.", keywords: ["toggle", "collapse", "details", "fold", "expand"], section: BASIC, action: turn("toggle") },
  { key: "page", label: "Page", icon: "icon:page", description: "Add a sub-page inside this page.", keywords: ["subpage", "sub-page", "new page", "child", "nest"], section: BASIC, action: { type: "link", mode: "page" } },
  { key: "quote", label: "Quote", icon: "icon:quote", hint: "\"", description: "Quote someone's words.", keywords: ["blockquote", "citation", ">", "\""], section: BASIC, action: turn("quote") },
  { key: "divider", label: "Divider", icon: "icon:divider", hint: "---", description: "Visually divide blocks.", keywords: ["hr", "rule", "line", "separator", "---"], section: BASIC, action: insert("divider") },
  { key: "callout", label: "Callout", icon: "icon:bulb", hint: "> [!tip]", description: "Make writing stand out.", keywords: ["note", "tip", "warning", "info", "admonition", "aside"], section: BASIC, action: turn("callout") },
  { key: "link", label: "Link to page", icon: "icon:link", hint: "[[", description: "Link to an existing page.", keywords: ["mention", "reference", "wiki", "[["], section: BASIC, action: { type: "link", mode: "link" } },
  { key: "image", label: "Image", icon: "icon:image", description: "Upload an image or embed one from a link.", keywords: ["picture", "photo", "img", "media"], section: MEDIA, action: insert("image") },
  { key: "animation", label: "Animation", icon: "icon:zap", description: "Show a picture that moves and can be touched.", keywords: ["animate", "animation", "manim", "moving", "interactive", "simulation", "chart"], section: MEDIA, action: { type: "animation", how: "pick" } },
  { key: "ask-animation", label: "Ask AI for an animation", icon: "icon:sparkle", description: "Say what should move, and AI makes it.", keywords: ["animate", "animation", "manim", "moving", "interactive", "simulation", "chart"], section: MEDIA, action: { type: "animation", how: "ask" } },
  { key: "write-animation", label: "Write an animation", icon: "icon:code", description: "Write the program of an animation yourself.", keywords: ["animate", "animation", "manim", "moving", "interactive", "simulation", "chart"], section: MEDIA, action: { type: "animation", how: "write" } },
  { key: "embed", label: "Embed a page", icon: "icon:layers", hint: "![[", description: "Show another page's text here, kept up to date.", keywords: ["embed", "transclude", "include", "show", "page", "![["], section: MEDIA, action: { type: "link", mode: "embed" } },
  { key: "file", label: "File", icon: "icon:attach", description: "Attach a file from your computer.", keywords: ["attachment", "attach", "upload", "pdf", "document", "spreadsheet"], section: MEDIA, action: { type: "files" } },
  { key: "code", label: "Code", icon: "icon:code", hint: "```", description: "Add a code snippet.", keywords: ["codeblock", "snippet", "pre", "```"], section: MEDIA, action: turn("code") },
  { key: "columns-2", label: "2 columns", icon: "icon:split", description: "Put blocks side by side in two columns.", keywords: ["columns", "columns 2", "column", "2 columns", "side by side", "layout", "split"], section: ADVANCED, action: { type: "columns", count: 2 } },
  { key: "columns-3", label: "3 columns", icon: "icon:split", description: "Put blocks side by side in three columns.", keywords: ["columns", "columns 3", "column", "3 columns", "side by side", "layout", "split"], section: ADVANCED, action: { type: "columns", count: 3 } },
  { key: "table", label: "Table", icon: "icon:table", hint: "|3x3|", description: "Add a simple table.", keywords: ["grid", "rows", "columns"], section: ADVANCED, action: insert("table") },
  { key: "math", label: "Block equation", icon: "icon:sigma", hint: "$$", description: "Display a standalone equation.", keywords: ["math", "equation", "latex", "tex", "katex", "formula", "$$"], section: ADVANCED, action: turn("math") },
  { key: "inline-equation", label: "Inline equation", icon: "icon:radical", hint: "$", description: "Write an equation inside a line of text.", keywords: ["math", "equation", "inline", "latex", "tex", "katex", "formula", "$"], section: ADVANCED, action: insert("inline-equation") },
  { key: "pages-view", label: "List of pages", icon: "icon:list", description: "Show pages you pick as a list, table, gallery or board.", keywords: ["pages", "view", "links", "collection", "pick"], section: DATABASE, action: { type: "pages-view" } },
  dbView("table", "Table view", "icon:table", "A database of notes as a table, with properties as columns.", ["table", "spreadsheet", "rows", "columns"]),
  dbView("kanban", "Board view", "icon:kanban", "A database of notes as a board, by status.", ["board", "kanban", "status", "columns"]),
  dbView("list", "List view", "icon:list", "A database of notes as a simple list.", ["list"]),
  dbView("gallery", "Gallery view", "icon:gallery", "A database of notes as cards with their covers.", ["gallery", "cards", "grid", "images"]),
  dbView("calendar", "Calendar view", "icon:calendar", "A database of notes on a calendar, by date.", ["calendar", "dates", "schedule", "month"]),
  dbView("chart", "Chart view", "icon:chart", "A database of notes counted or added up in a chart.", ["chart", "graph", "bars", "columns", "line", "pie", "ring", "number", "statistics"]),
  { key: "database", label: "Database", icon: "icon:database", description: "Show an existing tag database in the page.", keywords: ["table", "gallery", "database", "kanban", "board", "list", "inline", "tag", "view", "existing"], section: DATABASE, action: { type: "link", mode: "database" } },
  { key: "ask-ai", label: "Ask AI…", icon: "icon:sparkle", description: "Ask AI to write or change something here.", keywords: ["ai", "write", "draft", "assistant", "generate"], section: AI, action: { type: "ai", action: "ask" } },
  { key: "continue-ai", label: "Continue writing", icon: "icon:sparkle", description: "AI carries on from where you are.", keywords: ["ai", "continue", "more", "next", "write"], section: AI, action: { type: "ai", action: "continue" } },
  { key: "summarize-ai", label: "Summarize page", icon: "icon:sparkle", description: "AI sums up the page in a few points.", keywords: ["ai", "summary", "summarise", "tldr", "points"], section: AI, action: { type: "ai", action: "summarize" } },
  // Offered only while the page is empty (slash.ts).
  { key: "template", label: "Template…", icon: "icon:template", description: "Start this empty page from a template.", keywords: ["template", "start", "use"], section: TEMPLATES, action: { type: "template" } },
  // The diagrams plugin adds its choice right before this one, which also answers to "diagram" and "draw".
  { key: "board", label: "Whiteboard", icon: "icon:board", description: "Embed a whiteboard to work on in the page.", keywords: ["board", "canvas", "whiteboard", "embed", "diagram", "draw"], section: ADVANCED, action: { type: "link", mode: "board" } },
  { key: "deck", label: "Deck", icon: "icon:present", description: "Show a slide deck in the page, slide by slide.", keywords: ["deck", "slides", "slideshow", "presentation", "powerpoint", "talk"], section: ADVANCED, action: { type: "deck" } },
  { key: "smart-block", label: "Smart block", icon: "icon:code", description: "A small live block, such as a tracker, a countdown or a dashboard.", keywords: ["smart", "widget", "tracker", "dashboard", "habit", "countdown", "progress", "timer", "app", "live"], section: ADVANCED, action: { type: "smart-block" } },
  { key: "citation", label: "Citation", icon: "icon:book", hint: "[@", description: "Cite a paper from your references, such as [@key].", keywords: ["citation", "cite", "reference", "bibliography", "paper", "source", "pandoc", "bibtex", "[@"], section: ADVANCED, action: { type: "cite" } },
  { key: "smart-page", label: "Sections layout", icon: "icon:layout", description: "Cut the page into sections you can present, one slide each.", keywords: ["sections", "cards", "frames", "layout", "present", "slides", "talk"], section: ADVANCED, action: { type: "smart" } },
  ...WIDGET_CHOICES,
];

/** The views of the page's own project, for a page in one, and the parts of Home on the page that is Home. */
export const viewChoices = (views: readonly ProjectViewLink[]): Choice[] =>
  views.map(({ value, label, icon, description, keywords, home = false }) => ({
    key: `${home ? "home-part" : "project-view"}-${label.toLowerCase()}`,
    label,
    icon,
    description,
    keywords,
    section: home ? "Home" : "This project",
    action: { type: "project-view", value },
  }));

const colourName = (color: string) => color[0]!.toUpperCase() + color.slice(1);

/** Notion's colour rows: text colours, then backgrounds, each led by "Default". */
export function colorChoices(): Choice[] {
  const text = [null, ...NOTION_COLORS].map<Choice>((color) => ({
    key: `color-${color ?? "default"}`,
    label: color ? colourName(color) : "Default",
    icon: "A",
    iconClass: `kasten-swatch kasten-text_color-${color ?? "default"}`,
    description: color ? `Colour the text ${color}.` : "Remove the text colour.",
    keywords: color ? ["color", "colour", "text"] : ["color", "colour", "text", "clear"],
    section: COLOUR,
    action: { type: "color", mark: "text_color", color },
  }));
  const background = [null, ...NOTION_COLORS].map<Choice>((color) => ({
    key: `background-${color ?? "default"}`,
    label: `${color ? colourName(color) : "Default"} background`,
    icon: "A",
    iconClass: `kasten-swatch kasten-bg_color-${color ?? "default"}`,
    description: color ? `Highlight the text in ${color}.` : "Remove the background colour.",
    keywords: ["color", "colour", "highlight", "bg"],
    section: COLOUR,
    action: { type: "color", mark: "bg_color", color },
  }));
  return [...text, ...background];
}

/** Everything the slash menu offers, in order. */
export const SLASH_CHOICES: Choice[] = [...BLOCK_CHOICES, ...colorChoices()];

/** The slash menu's choices now: the app's own, then those of the plugins that are on. */
export function slashChoices(): Choice[] {
  const list = [...SLASH_CHOICES];
  for (const choice of pluginSlash()) {
    const at = choice.before ? list.findIndex((c) => c.key === choice.before) : -1;
    list.splice(at < 0 ? list.length : at, 0, choice);
  }
  return list;
}

/** The kinds "Turn into" offers, in Notion's order. */
export const TURN_INTO: BlockKind[] = ["text", "h1", "h2", "h3", "bullet", "numbered", "todo", "toggle", "code", "quote", "callout", "math"];

const compact = (s: string) => s.toLowerCase().replace(/[\s-]+/g, "");

function score(choice: Choice, query: string): number {
  const label = choice.label.toLowerCase();
  const keywords = choice.keywords.map((k) => k.toLowerCase());
  // Its own name before another choice that answers to the same word ("citation" is Citation, then Quote).
  if (label === query) return 5;
  if (keywords.includes(query)) return 4;
  if (label.startsWith(query)) return 3;
  if ([...label.split(/[\s-]+/), ...keywords].some((w) => w.startsWith(query))) return 2;
  return compact(label).startsWith(compact(query)) ? 1 : 0;
}

const wordsIn = (text: string) => text.split(/[\s-]+/).filter(Boolean);

/** Whether each word of `query` starts one of `text`'s, give or take a letter ("tabel", "headng 1"). */
const nearly = (text: string, query: string) => wordsIn(query).every((typed) => wordsIn(text).some((word) => word.startsWith(typed)) || nearWordStart(text, typed));

/** What a slip of the finger may have meant: the label, and keywords long enough not to be met by chance. */
const nearlyNamed = (choice: Choice, query: string) => nearly([choice.label, ...choice.keywords.filter((k) => k.length > 3)].join(" ").toLowerCase(), query);

/** The choices matching what was typed after "/", best first; all of them for an empty query. Words with a letter
 * wrong count only when nothing matches as typed. Among equal matches the one with the higher `weight` comes first. */
export function matchChoices(choices: readonly Choice[], query: string, weight: (choice: Choice) => number = () => 0): Choice[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...choices];
  const ranked = (by: (choice: Choice) => number) =>
    choices
      .map((choice, index) => ({ choice, index, score: by(choice) }))
      .filter((m) => m.score > 0)
      .map((m) => ({ ...m, weight: weight(m.choice) }))
      .sort((a, b) => b.score - a.score || b.weight - a.weight || a.index - b.index)
      .map((m) => m.choice);
  const found = ranked((choice) => score(choice, q));
  return found.length > 0 ? found : ranked((choice) => Number(nearlyNamed(choice, q)));
}

/** Whether a space after `query` can still be part of a choice's name. Words that only come near one must have more of
 * its name to come ("headng 1"): anything else ("and/or", "/test this") is plain text. */
export function goesOn(choices: readonly Choice[], query: string): boolean {
  const q = query.trim().toLowerCase();
  return choices.some((choice) => score(choice, q) > 0 || (wordsIn(choice.label).length > wordsIn(q).length && nearly(choice.label.toLowerCase(), q)));
}
