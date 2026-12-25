// A large paste is handed out in parts that give the same blocks as all of it.

import { Fragment, Slice, type Node, type NodeType } from "@milkdown/kit/prose/model";
import { schemaCtx } from "@milkdown/kit/core";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { milkdownCodec } from "./milkdown-codec";
import { sliceFeed, textFeed, type Feed, type Part } from "./paste-feed";

const editor = useTestEditor();
const empty = () => editor.ctx.get(schemaCtx).nodes.paragraph!.create();
const feedOf = (text: string, size: number) => textFeed(milkdownCodec(editor.ctx), text, empty, size);

/** All parts, and the Markdown each time of what was still to come. */
function parts(text: string, size: number) {
  const feed = feedOf(text, size)!;
  const all: Part[] = [feed.first];
  const rests: string[] = [];
  for (;;) {
    rests.push(feed.rest()[0]?.src ?? "");
    const part = feed.next(size);
    if (!part) break;
    all.push(part);
  }
  return { all: [...all, feed.last], rests };
}
/** The text the parts were read from, put together again. */
const written = (all: readonly Part[]) => all.map((part) => (part.own?.units ?? []).map((u, i) => (i === 0 && part.own ? u.gap.trimStart() : u.gap) + u.src).join("")).join("|");
const words = (nodes: readonly Node[]) => nodes.map((n) => n.textContent).join("\n");

describe("the parts of a long text", () => {
  it("are cut where blocks end, each about as large as asked for", () => {
    const text = Array.from({ length: 60 }, (_, i) => (i % 6 === 3 ? `\`\`\`\ncode ${i}\n\nmore ${i}\n\`\`\`` : `Paragraph ${i} ${"words ".repeat(20)}`.trim())).join("\n\n");
    const { all } = parts(text, 500);
    expect(all.length).toBeGreaterThan(8);
    expect(written(all).replace(/\|/g, "\n\n")).toBe(text);
    // Three paragraphs at the most: 500 characters and the block that goes over.
    expect(Math.max(...all.map((part) => words(part.nodes).length))).toBeLessThan(700);
    expect(all.every((part) => !part.joins)).toBe(true);
  });

  it("go on inside a list without an end, and between the lines of a log", () => {
    const list = parts(Array.from({ length: 400 }, (_, i) => `* Item ${i} of it`).join("\n"), 300).all;
    expect(list.length).toBeGreaterThan(10);
    // The first and the last part stand alone (the last is the line the caret is left in), the others go on with the first.
    expect(list.slice(1, -1).every((part) => part.joins)).toBe(true);
    const log = Array.from({ length: 400 }, (_, i) => `12:00:${i % 60} INFO line ${i}`).join("\n");
    const lines = parts(log, 300).all;
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.map((part) => part.own?.units.map((u) => u.src).join("") ?? "").filter(Boolean).join("\n")).toBe(log);
  });

  it("grow with a long list or table they go on with, so that it is not drawn anew for every few rows", () => {
    const sizes = (feed: Feed) => {
      const all = [feed.first];
      for (let part = feed.next(300); part; part = feed.next(300)) all.push(part);
      return all.map((part) => part.nodes.reduce((n, node) => n + node.childCount, 0));
    };
    const { table, table_header_row, table_header, table_row, table_cell, paragraph } = editor.ctx.get(schemaCtx).nodes as Record<string, NodeType>;
    const row = (type: NodeType, cell: NodeType, words: string) => type.create(null, [cell.create(null, paragraph!.create(null, type.schema.text(words)))]);
    const rows = [row(table_header_row!, table_header!, "Name"), ...Array.from({ length: 2000 }, (_, i) => row(table_row!, table_cell!, `Row ${i}`))];
    const inTable = sizes(sliceFeed(milkdownCodec(editor.ctx), new Slice(Fragment.from(table!.create(null, rows)), 0, 0), empty, 300)!);
    const inList = sizes(feedOf(Array.from({ length: 2000 }, (_, i) => `* Item ${i} of it`).join("\n"), 300)!);
    for (const [parts, all] of [[inTable, 2001], [inList, 2000]] as const) {
      expect(parts.reduce((a, b) => a + b, 0)).toBe(all);
      expect(parts.length).toBeLessThan(150);
      // Still no more than a small share of it at once.
      expect(Math.max(...parts)).toBeLessThan(all / 20);
    }
  });

  it("have the last block of the text as their end, where the caret is left", () => {
    const { all } = parts(`${"First words. ".repeat(30).trim()}\n\nLast words.`, 300);
    expect(all).toHaveLength(2);
    expect(words(all[1]!.nodes)).toBe("Last words.");
  });

  it("are none for what cannot be cut: one line, or one piece of code", () => {
    expect(feedOf("x1y2z3 ".repeat(2000), 300)).toBeNull();
    expect(feedOf(`\`\`\`\n${"x = 1\n\n".repeat(2000)}\`\`\`\n`, 300)).toBeNull();
  });

  it("leave the rest of the text to write at every moment", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${"words ".repeat(10)}`.trim()).join("\n\n");
    const { all, rests } = parts(text, 300);
    expect(rests.at(-1)).toBe("");
    const last = all.at(-1)!.own!.units.map((u) => u.src).join("\n\n");
    rests.slice(0, -1).forEach((rest, i) => {
      const before = all.slice(0, i + 1).flatMap((part) => part.own!.units.map((u) => u.src));
      expect([...before, rest, last].join("\n\n")).toBe(text);
    });
  });
});
