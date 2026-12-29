// A page's blocks as Markdown: CommonMark with GitHub's tables, to-dos, footnotes and alerts, so that it reads the same in any editor
// and as plain text.

import type { Block, Inline, Item, Page } from "@kastenflow/web-viewer/render";

import { cellText, figureText, footnoteName, lineText, paragraphText, summaryHtml, type Around } from "./inline";

/** The callouts GitHub draws, by the word the app shows. */
const ALERTS: Record<string, string> = { Note: "NOTE", Tip: "TIP", Important: "IMPORTANT", Warning: "WARNING", Caution: "CAUTION" };

const indented = (text: string, by: string): string => text.replace(/\n(?!\n|$)/g, `\n${by}`);
const quoted = (text: string): string =>
  text
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");

/** A fence longer than any run of `sign` in the text. */
const fenceFor = (text: string, sign: string, least: number): string => sign.repeat(Math.max(least, ...[...text.matchAll(new RegExp(`\\${sign}+`, "g"))].map((m) => m[0].length + 1)));

function code(lang: string, text: string): string {
  const word = lang.replace(/\s+/g, " ").trim();
  const fence = fenceFor(text, word.includes("`") ? "~" : "`", 3);
  return `${fence}${word}\n${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${fence}`;
}

/** Columns wider than this are not padded: the lines would no longer fit beside each other on a screen. */
const NARROW = 32;

function table(block: Extract<Block, { type: "table" }>, around: Around): string {
  const width = Math.max(block.head.length, ...block.rows.map((row) => row.length));
  const line = (row: Inline[][]) => Array.from({ length: width }, (_, i) => cellText(row[i] ?? [], around));
  const rows = [line(block.head), ...block.rows.map(line)];
  const size = (text: string) => [...text].length;
  const widths = Array.from({ length: width }, (_, i) => {
    const most = Math.max(3, ...rows.map((row) => size(row[i]!)));
    return most <= NARROW ? most : 3;
  });
  const pad = (text: string, i: number) => {
    const space = " ".repeat(Math.max(0, widths[i]! - size(text)));
    return block.align[i] === "right" ? space + text : text + space;
  };
  const rule = widths.map((w, i) => {
    const align = block.align[i];
    return `${align === "left" || align === "center" ? ":" : "-"}${"-".repeat(w - 2)}${align === "right" || align === "center" ? ":" : "-"}`;
  });
  const [head, ...body] = rows.map((row) => `| ${row.map(pad).join(" | ")} |`);
  return [head, `| ${rule.join(" | ")} |`, ...body].join("\n");
}

/** Whether `next` can follow `before` in a tight list without an empty line. */
function standsClose(before: Block, next: Block): boolean {
  if (next.type === "list") return before.type !== "list" && (!next.ordered || next.start === 1) && (next.items[0]?.children.length ?? 0) > 0;
  return next.type === "code" || next.type === "quote" || next.type === "heading" || before.type === "code" || before.type === "heading";
}

function list(block: Extract<Block, { type: "list" }>, around: Around, other: boolean): string {
  const items = block.items.map((item: Item, i) => {
    const marker = block.ordered ? `${block.start + i}${other ? ")" : "."}` : other ? "*" : "-";
    const parts = written(item.children, around, true);
    let body = "";
    parts.forEach((part, k) => {
      if (k > 0) body += !block.loose && standsClose(part.before!, part.block) ? "\n" : "\n\n";
      body += part.text;
    });
    const task = item.checked === undefined ? "" : item.checked ? "[x] " : "[ ] ";
    return `${marker} ${indented(task + body, " ".repeat(marker.length + 1))}`.trimEnd();
  });
  return items.join(block.loose ? "\n\n" : "\n");
}

function callout(block: Extract<Block, { type: "callout" }>, around: Around): string {
  const title = lineText(block.title, around);
  const body = blocksText(block.children, around);
  const kind = ALERTS[block.callout.label];
  // GitHub knows no title of its own in an alert, so it is the first line.
  if (!kind) return quoted([`**${block.callout.icon} ${boldable(block.title, around) || block.callout.label}**`, body].filter(Boolean).join("\n\n"));
  const close = !title && block.children[0]?.type === "paragraph";
  return quoted(`[!${kind}]${title ? `\n**${boldable(block.title, around)}**` : ""}${body ? (close ? "\n" : "\n\n") + body : ""}`);
}

/** A title that is set in bold as a whole: bold inside it would end that. */
const boldable = (nodes: readonly Inline[], around: Around): string => lineText(nodes.flatMap((n) => (n.type === "strong" ? n.children : [n])), around);

function one(block: Block, around: Around, other: boolean, inItem: boolean): string {
  switch (block.type) {
    case "paragraph":
      return paragraphText(block.children, around) || "<br>";
    case "heading": {
      const text = lineText(block.children, around);
      return `${"#".repeat(block.level)} ${text.replace(/(^|[ \t])(#+)$/, "$1\\$2")}`.trimEnd();
    }
    case "list":
      return list(block, around, other);
    case "quote":
      return quoted(blocksText(block.children, around));
    case "callout":
      return callout(block, around);
    case "toggle":
      return [`<details${block.open ? " open" : ""}>\n<summary>${summaryHtml(block.summary, around)}</summary>`, blocksText(block.children, around), "</details>"].filter(Boolean).join("\n\n");
    case "columns":
      return block.columns.map((column) => blocksText(column, around)).filter(Boolean).join("\n\n");
    case "code":
      return code(block.lang, block.text);
    case "math": {
      const fence = fenceFor(block.tex, "$", 2);
      return `${fence}\n${block.tex.trim()}\n${fence}`;
    }
    case "rule":
      // `- ---` is a line, not a line in an item.
      return inItem ? "___" : "---";
    case "table":
      return table(block, around);
    case "page":
    case "embed":
      return paragraphText([{ type: "mention", target: block.target, label: block.label }], around);
    case "bookmark":
      return paragraphText([{ type: "link", target: { to: "web", href: block.href }, children: [{ type: "text", text: block.title }] }], around);
    case "figure": {
      const address = around.picture(block.picture);
      return address === null ? paragraphText([{ type: "text", text: block.caption || block.alt || "Picture" }], around) : figureText(address, block.alt, block.caption);
    }
    case "raw":
      return block.text.replace(/<!--[\s\S]*?-->/g, "").trim();
  }
}

interface Written {
  block: Block;
  /** The block that was written before it. */
  before: Block | null;
  text: string;
}

function written(blocks: readonly Block[], around: Around, inItem = false): Written[] {
  const out: Written[] = [];
  // Two lists in a row stay two when their marks differ.
  let other = false;
  for (const block of blocks.flatMap((b) => (b.type === "columns" ? b.columns.flat() : [b]))) {
    const before = out.at(-1)?.block ?? null;
    other = block.type === "list" && before?.type === "list" && before.ordered === block.ordered ? !other : false;
    const text = one(block, around, other, inItem);
    if (text) out.push({ block, before, text });
  }
  return out;
}

export const blocksText = (blocks: readonly Block[], around: Around): string => written(blocks, around).map((part) => part.text).join("\n\n");

/** A page's blocks, and its footnotes after them. */
export function pageText(page: Page, around: Around): string {
  const notes = page.footnotes.map((note) => `[^${footnoteName(note)}]: ${indented(blocksText(note.children, around), "    ")}`.trimEnd());
  return [blocksText(page.blocks, around), notes.join("\n")].filter(Boolean).join("\n\n");
}
