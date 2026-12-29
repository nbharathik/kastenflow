// Lists and quotes in each other without end. A line of a few hundred
// characters can nest hundreds of them, and a window that lays them out goes
// down. A block nested deeper than anyone writes is shown as the text it is,
// which also keeps its bytes when the page is saved.

import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { InitReady, remarkPluginsCtx } from "@milkdown/kit/core";
import type { Fragment, Node } from "@milkdown/kit/prose/model";

import type { MdNode } from "./blocks/mdast";

/** Parts in parts: a list and its item are two. */
export const DEEPEST = 60;

/** Whether something in `roots` stands deeper than `DEEPEST`. Asked without recursion, which would itself run out of room. */
function tooDeep<T>(roots: readonly T[], childrenOf: (node: T) => readonly T[]): boolean {
  let level = roots;
  for (let depth = 1; level.length > 0; depth++) {
    if (depth > DEEPEST) return true;
    level = level.flatMap(childrenOf);
  }
  return false;
}

const inTree = (node: MdNode): readonly MdNode[] => node.children ?? [];
const inBlock = (node: Node): readonly Node[] => node.content.content;

/** Whether blocks of the page nest too deep to be drawn. */
export const nodesTooDeep = (content: Fragment): boolean => tooDeep(content.content, inBlock);

/** The blocks of a page as they were read from `source`, those too deep each as its own text. */
export const withoutDeep = (blocks: MdNode[], source: string): MdNode[] =>
  blocks.map((block) => {
    if (!tooDeep([block], inTree)) return block;
    const { position } = block;
    const text = { type: "html", value: source.slice(position?.start.offset ?? 0, position?.end.offset), position };
    return { type: "paragraph", children: [text], position };
  });

/** The first of the steps between the text and the page: the others go through a block by recursion. */
export const shallowBlocks: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(InitReady);
  const step = {
    plugin: () => (tree: unknown, file: { value?: unknown }) => {
      const root = tree as MdNode;
      if (root.children) root.children = withoutDeep(root.children, String(file.value ?? ""));
    },
    options: {},
  };
  ctx.update(remarkPluginsCtx, (steps) => [step as never, ...steps]);
  return () => ctx.update(remarkPluginsCtx, (steps) => steps.filter((one) => one !== (step as never)));
};
