// The live things of a page, one after another, replaced by what stands for them: an embedded page by its own blocks, everything else by
// what its kind answers (`stills/`). What comes out holds only blocks every writer knows.

import { readPage, type Block, type Inline, type Page, type Resolver, type Target } from "@kastenflow/web-viewer/render";

import { kindOf, stillOf, type StillContext, type Thing } from "../stills/registry";
import type { Still } from "../types";
import type { Assets } from "./assets";
import { counted, namedApart, withNotes } from "./footnotes";

/** Pages shown inside pages deeper than this are only named: two that show each other would never end. */
const DEEPEST = 4;

export interface Around {
  ctx: StillContext;
  assets: Assets;
  /** A note's body and what it is; null when it cannot be read. */
  note(path: string): Promise<{ body: string; smart?: { path: string; id: string }; resolver: Resolver } | null>;
  /** The blocks of one section of a Markdown body, or null when it has none by that name. */
  section(body: string, heading: string): string | null;
  /** Told of what could not come along, in a sentence. */
  missed(words: string): void;
}

const words = (text: string): Inline[] => [{ type: "text", text }];
const paragraph = (children: Inline[]): Block => ({ type: "paragraph", children });

/** What a link to `target` reads as, when the thing itself is not shown. */
const mention = (target: Target, label: string): Block => paragraph([{ type: "mention", target, label }]);

/** A still's own blocks with their pictures taken along: those drawn for it, and those of the vault. One that cannot be read is left out. */
async function placed(blocks: readonly Block[], still: Still, assets: Assets): Promise<Block[]> {
  const out: Block[] = [];
  for (const block of blocks) {
    if (block.type === "figure" && block.picture.from === "vault") {
      const { path } = block.picture;
      const drawn = still.drawn?.get(path);
      if (drawn) out.push({ ...block, picture: { from: "vault", path: await assets.drawn(drawn) } });
      else if (await assets.picture(path)) out.push(block);
      else if (block.caption || block.alt) out.push(paragraph(words(block.caption || block.alt)));
    } else if (block.type === "columns") {
      const columns: Block[][] = [];
      for (const column of block.columns) columns.push(await placed(column, still, assets));
      out.push({ ...block, columns });
    } else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") out.push({ ...block, children: await placed(block.children, still, assets) });
    else out.push(block);
  }
  return out;
}

/** A still as blocks: its name, then the same thing in plain blocks, a picture, or at least its words. */
export async function blocksOfStill(still: Still, target: Target | null, assets: Assets): Promise<Block[]> {
  const name: Block = paragraph([{ type: "strong", children: target ? [{ type: "mention", target, label: still.title }] : words(still.title) }]);
  const out: Block[] = [];
  if (still.picture) out.push({ type: "figure", picture: { from: "vault", path: await assets.drawn(still.picture) }, alt: still.description || still.title, caption: still.title, scale: 1 });
  if (still.blocks?.length) out.push(...(still.picture ? [] : [name]), ...(await placed(still.blocks, still, assets)));
  if (out.length === 0) out.push(name, ...(still.description && still.description !== still.title ? [paragraph(words(still.description))] : []));
  return out;
}

export async function expandPage(page: Page, around: Around, seen: readonly string[] = [around.ctx.from]): Promise<Page> {
  let math = page.math;
  const { ctx } = around;
  /** The footnotes of the pages shown in this one. */
  const theirs: Page["footnotes"] = [];
  let shown = 0;

  const each = async (blocks: readonly Block[]): Promise<Block[]> => {
    const out: Block[] = [];
    for (const block of blocks) {
      ctx.signal?.throwIfAborted();
      out.push(...(await one(block)));
    }
    return out;
  };

  async function one(block: Block): Promise<Block[]> {
    switch (block.type) {
      case "embed":
        return embed(block);
      case "code": {
        const thing: Thing = { target: null, part: "", label: block.lang, lang: block.lang, text: block.text };
        const kind = kindOf(thing, ctx);
        return kind ? blocksOfStill(await stillOf(kind, thing, ctx), null, around.assets) : [block];
      }
      case "list":
        return [{ ...block, items: await Promise.all(block.items.map(async (item) => ({ ...item, children: await each(item.children) }))) }];
      case "quote":
      case "callout":
      case "toggle":
        return [{ ...block, children: await each(block.children) }];
      case "columns": {
        const columns: Block[][] = [];
        for (const column of block.columns) columns.push(await each(column));
        return [{ ...block, columns }];
      }
      case "figure": {
        if (block.picture.from !== "vault" || (await around.assets.picture(block.picture.path))) return [block];
        around.missed(`The picture “${block.picture.path}” could not be read, so its name stands in its place.`);
        return [paragraph(words(block.caption || block.alt || block.picture.path))];
      }
      case "raw": {
        // A person's comment (`<!-- … -->`) is not for paper; of a tag the app does not draw the words are.
        if (!/^\s*</.test(block.text)) return [block];
        const left = block.text.replace(/<!--[\s\S]*?-->|<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        return left ? [paragraph(words(left))] : [];
      }
      case "paragraph": {
        const only = block.children.length === 1 ? block.children[0]! : null;
        // A file alone on its line (a PDF, a sound) is shown there, however its link is written.
        if (only?.type === "mention" && only.target.to === "file") return embed({ type: "embed", target: only.target, heading: "", label: only.label });
        await inlinePictures(block);
        return [block];
      }
      default:
        await inlinePictures(block);
        return [block];
    }
  }

  /** Pictures in the middle of a line are read as well. */
  async function inlinePictures(block: Block): Promise<void> {
    const found: string[] = [];
    const walk = (nodes: readonly Inline[]): void => {
      for (const node of nodes) {
        if (node.type === "picture" && node.picture.from === "vault") found.push(node.picture.path);
        else if ("children" in node) walk(node.children);
      }
    };
    if (block.type === "paragraph" || block.type === "heading") walk(block.children);
    else if (block.type === "table") for (const row of [block.head, ...block.rows]) row.forEach(walk);
    for (const path of found) if (!(await around.assets.picture(path))) around.missed(`The picture “${path}” could not be read, so its name stands in its place.`);
  }

  async function embed(block: Extract<Block, { type: "embed" }>): Promise<Block[]> {
    const { target, heading, label } = block;
    const thing: Thing = { target, part: heading || (target.to === "tag" ? (target.view ?? "") : ""), label, lang: "", text: "" };
    if (target.to === "note") {
      const note = await around.note(target.path);
      if (!note) return [mention(target, label)];
      if (note.smart) thing.smart = note.smart;
      else {
        // A page inside itself, or too deep: its name is a link to it.
        if (seen.includes(target.path) || seen.length > DEEPEST) return [mention(target, label)];
        const part = heading ? around.section(note.body, heading) : note.body;
        if (part === null) return [mention(target, `${label} › ${heading}`)];
        const inner = await expandPage(readPage(heading ? withNotes(part, note.body) : part, note.resolver), { ...around, ctx: { ...ctx, from: target.path } }, [...seen, target.path]);
        math ||= inner.math;
        if (inner.footnotes.length > 0) theirs.push(...namedApart(inner, `p${++shown}`));
        // Its headings keep their words but not their marks, which this page's own have already.
        const name = paragraph([{ type: "strong", children: [{ type: "mention", target, label }] }]);
        return [{ type: "quote", children: [name, ...inner.blocks] }];
      }
    }
    const kind = kindOf(thing, ctx);
    return kind ? blocksOfStill(await stillOf(kind, thing, ctx), target, around.assets) : [mention(target, label)];
  }

  const blocks = await each(page.blocks);
  const own = await Promise.all(page.footnotes.map(async (note) => ({ ...note, children: await each(note.children) })));
  const footnotes = counted(blocks, [...own, ...theirs]);
  let count = 0;
  const renumber = (list: Block[]): Block[] => {
    for (const block of list) {
      if (block.type === "heading") block.id = `h-${++count}`;
      else if (block.type === "columns") block.columns.forEach(renumber);
      else if (block.type === "list") block.items.forEach((item) => renumber(item.children));
      else if ("children" in block && block.type !== "paragraph") renumber(block.children as Block[]);
    }
    return list;
  };
  // Formulas a still brought along count as well.
  return { blocks: renumber(blocks), footnotes, math: math || blocks.some((b) => b.type === "math") };
}
