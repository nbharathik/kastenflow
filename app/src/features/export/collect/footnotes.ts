// The footnotes of a page and of the pages shown inside it, as one list: each page counts its own from one, a file cannot.

import type { Block, Footnote, Inline, Page } from "@kastenflow/web-viewer/render";

type Mark = Extract<Inline, { type: "footnote" }>;

function marksOf(nodes: readonly Inline[]): Mark[] {
  return nodes.flatMap((node) => (node.type === "footnote" ? [node] : "children" in node ? marksOf(node.children) : []));
}

/** The marks of footnotes in `blocks`, as they are read. */
export function marksIn(blocks: readonly Block[]): Mark[] {
  return blocks.flatMap((block): Mark[] => {
    switch (block.type) {
      case "paragraph":
      case "heading":
        return marksOf(block.children);
      case "table":
        return [block.head, ...block.rows].flatMap((row) => row.flatMap(marksOf));
      case "list":
        return block.items.flatMap((item) => marksIn(item.children));
      case "columns":
        return block.columns.flatMap(marksIn);
      case "callout":
      case "toggle":
        return [...("title" in block && Array.isArray(block.title) ? marksOf(block.title) : []), ...("summary" in block && Array.isArray(block.summary) ? marksOf(block.summary) : []), ...marksIn(block.children)];
      case "quote":
        return marksIn(block.children);
      default:
        return [];
    }
  });
}

/** `page` with names for its footnotes that no other page in the same file has. */
export function namedApart(page: Page, prefix: string): Footnote[] {
  const marks = [...marksIn(page.blocks), ...page.footnotes.flatMap((note) => marksIn(note.children))];
  for (const mark of marks) mark.id = `${prefix}-${mark.id}`;
  return page.footnotes.map((note) => ({ ...note, id: `${prefix}-${note.id}` }));
}

/** The notes in the order their marks are read, counted from one; the marks get the same numbers. One that nothing names comes last. */
export function counted(blocks: readonly Block[], notes: readonly Footnote[]): Footnote[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const out: Footnote[] = [];
  const numbers = new Map<string, number>();
  const take = (marks: readonly Mark[]): void => {
    for (const mark of marks) {
      if (!numbers.has(mark.id)) {
        numbers.set(mark.id, numbers.size + 1);
        const note = byId.get(mark.id);
        if (note) out.push({ ...note, n: numbers.size });
      }
      mark.n = numbers.get(mark.id)!;
    }
  };
  take(marksIn(blocks));
  // A note may name others, so the list grows while it is read.
  for (let at = 0; at < out.length; at++) take(marksIn(out[at]!.children));
  for (const note of notes) if (!numbers.has(note.id)) out.push({ ...note, n: numbers.set(note.id, numbers.size + 1).size });
  return out;
}

/** One section of a page's Markdown with the footnotes it names, which are often written at the end of the page. */
export function withNotes(section: string, body: string): string {
  const definitions = body.match(/^\[\^[^\]\n]+\]:.*(?:\n(?: {2,}|\t).*)*/gm) ?? [];
  const wanted = definitions.filter((text) => {
    const mark = text.slice(0, text.indexOf("]") + 1);
    return section.includes(mark) && !section.includes(text);
  });
  return wanted.length > 0 ? `${section.trimEnd()}\n\n${wanted.join("\n\n")}\n` : section;
}
