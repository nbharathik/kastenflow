// Whether the pages an answer names are there, and were looked at for it. An
// answer names pages as [[links]]; this compares them with the vault's notes
// and with what the chat opened: the tools' results and the question's
// context, of this answer and of those before it in the thread. No AI is asked
// again. A wrong alarm is worse than none, so whatever cannot be told is `ok`.

import { isDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { directoryOf } from "../workspace/links";
import { isAgentProvider } from "./agents/names";
import { parseBlocks, type Block } from "./markdown/blocks";
import { parseInline, type Inline } from "./markdown/inline";
import { answerText, type Answer, type Message } from "./thread";
import { withoutPageEnding } from "../../lib/vault/note-name";

export interface Source {
  /** The page as the answer names it: a title or a path. */
  target: string;
  /** The words to show for it. */
  label: string;
  /** `missing`: no page has that name. `unread`: it is there, and the chat never opened it. */
  state: "ok" | "missing" | "unread";
  /** The page's path, when the name picks one. */
  path?: string;
}

export interface SourceContext {
  /** The thread's messages; those after the answer are not looked at. */
  messages: readonly Message[];
  notes: readonly NoteMeta[];
  boards?: readonly { path: string; title: string }[];
}

type Wiki = Extract<Inline, { type: "wiki" }>;

/** Files a link can name that are not pages: they are not in the list of notes, so nothing is said of them. */
const OTHER_FILE = /\.(canvas|deck|drawio|svg|png|jpe?g|gif|webp|pdf|tex|sty|cls|bst|bib|csv|ya?ml|html?|txt|mp[34]|zip)$/i;

/** Tools whose result names things and holds no page's text. Every other result that does not say which pages it came
 * from may have shown some of theirs (a search gives snippets, a list of notes the start of each). */
const NAMES_ONLY: ReadonlySet<string> = new Set(["update_plan", "server_status", "list_tags", "list_boards", "list_decks", "list_diagrams", "latex_list", "list_setups", "list_collections"]);

/** Context whose pages the window does not know one by one. */
const MANY_PAGES: ReadonlySet<string> = new Set(["board", "tag", "search"]);

const REVIEW = /waiting for review/i;
const keyOf = (name: string) => withoutPageEnding(name.trim().toLowerCase());
const stemOf = (path: string) => keyOf(path.slice(path.lastIndexOf("/") + 1).replace(OTHER_FILE, ""));

function wikis(nodes: readonly Inline[]): Wiki[] {
  return nodes.flatMap((node) => (node.type === "wiki" ? [node] : "children" in node ? wikis(node.children) : []));
}

/** The text of a block that can hold links: code and equations hold none. */
function texts(block: Block): string[] {
  switch (block.type) {
    case "paragraph":
    case "heading":
      return [block.text];
    case "quote":
      return block.blocks.flatMap(texts);
    case "list":
      return block.items.flatMap((item) => item.blocks.flatMap(texts));
    case "table":
      return [...block.head, ...block.rows.flat()];
    default:
      return [];
  }
}

/** The pages a text links to. Only [[links]] go to pages: the chat draws any other address that is not the web's as plain words. */
export function linksIn(markdown: string): Wiki[] {
  if (!markdown.includes("[[")) return [];
  return parseBlocks(markdown).flatMap((block) => texts(block).flatMap((text) => wikis(parseInline(text))));
}

/** The titles a change was asked for with, however deep: a batch holds many. */
function titlesIn(value: unknown, depth = 0): string[] {
  if (!value || typeof value !== "object" || depth > 5) return [];
  return Object.entries(value).flatMap(([key, one]) => ((key === "title" || key === "new_title") && typeof one === "string" ? [one] : titlesIn(one, depth + 1)));
}

interface Opened {
  paths: Set<string>;
  /** Names a tool or the context used: a page made but not applied yet, a deck, a page renamed or put in the trash. */
  names: Set<string>;
  /** Some text came from pages the window cannot name: then none is said not to have been opened. */
  unsure: boolean;
}

/** What the thread opened up to and with `messages`. Pages opened or made for an earlier answer count: the model still has them. */
function openedIn(messages: readonly Message[]): Opened {
  const out: Opened = { paths: new Set(), names: new Set(), unsure: false };
  const add = (path: string) => {
    out.paths.add(keyOf(path));
    out.names.add(stemOf(path));
  };
  for (const message of messages) {
    if (message.role === "user") {
      for (const chip of message.context) {
        if (MANY_PAGES.has(chip.kind)) out.unsure = true;
        if (chip.kind === "note" || chip.kind === "cards") chip.ref.forEach(add);
        if (chip.selection) add(chip.selection.source.path);
        out.names.add(keyOf(chip.label));
      }
      continue;
    }
    for (const part of message.parts) {
      if (part.kind !== "tool" || !part.result?.ok) continue;
      const { call, result } = part;
      result.paths.forEach(add);
      const waits = REVIEW.test(result.summary);
      if ((result.paths.length === 0 && !waits && !NAMES_ONLY.has(call.name)) || result.paths.some((p) => p.endsWith(".canvas"))) out.unsure = true;
      // The words searched for name no page.
      if (call.name.startsWith("search")) continue;
      for (const title of titlesIn(call.input)) out.names.add(keyOf(title));
      for (const [, name = ""] of result.summary.matchAll(/“([^”]+)”/g)) out.names.add(keyOf(name));
    }
  }
  return out;
}

/** The pages `answer` names, each once, and how each stands. None while it streams, or when it did not end well. */
export function checkSources(answer: Answer, { messages, notes, boards = [] }: SourceContext): Source[] {
  // A list of notes that is not there yet would make every page missing.
  if (answer.status !== "done" || notes.length === 0) return [];
  const links = linksIn(answerText(answer));
  if (links.length === 0) return [];
  const at = messages.findIndex((m) => m.id === answer.id);
  const opened = openedIn(at < 0 ? [answer] : messages.slice(0, at + 1));
  // A coding agent opens files in ways the window is not told of.
  const unsure = opened.unsure || isAgentProvider(answer.provider);
  const directory = directoryOf(notes);
  const found = new Map<string, Source>();
  for (const { title: target, label } of links) {
    const key = keyOf(target);
    if (found.has(key)) continue;
    const went = directory.resolve(target, { path: "", project: null });
    const source: Source = { target, label, state: "ok", ...(went && "note" in went ? { path: went.note.path } : {}) };
    if (!went) {
      const known =
        isDay(target) ||
        OTHER_FILE.test(target) ||
        opened.names.has(key) ||
        opened.paths.has(key) ||
        boards.some((b) => keyOf(b.title) === key || keyOf(b.path) === key) ||
        // Links do not go to templates, and yet they are there.
        notes.some((n) => keyOf(n.title) === key || keyOf(n.path) === key);
      if (!known) source.state = "missing";
    } else if (!unsure && !opened.names.has(key)) {
      const pages = "note" in went ? [went.note] : went.choices;
      if (!pages.some((page) => opened.paths.has(keyOf(page.path)))) source.state = "unread";
    }
    found.set(key, source);
  }
  return [...found.values()];
}

const pages = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** One line for what does not match; null when everything does. */
export function sourcesLine(sources: readonly Source[]): string | null {
  const missing = sources.filter((s) => s.state === "missing").length;
  const unread = sources.filter((s) => s.state === "unread").length;
  const said = [
    ...(missing ? [`${pages(missing)} ${missing === 1 ? "is" : "are"} not in your notes`] : []),
    ...(unread ? [`${pages(unread)} ${unread === 1 ? "was" : "were"} not opened for this answer`] : []),
  ];
  return said.length ? said.join(" · ") : null;
}
