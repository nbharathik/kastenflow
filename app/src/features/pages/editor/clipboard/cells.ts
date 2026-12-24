// A pasted cell is aligned only when it says so. Milkdown reads every other one
// as aligned to the left, and the file would then say `:---` in every column.

import type { TagParseRule } from "@milkdown/kit/prose/model";
import { tableCellSchema, tableHeaderSchema } from "@milkdown/kit/preset/gfm";

const said = (rules: readonly TagParseRule[] | undefined): TagParseRule[] =>
  (rules ?? []).map((rule) => ({
    ...rule,
    getAttrs(dom) {
      const attrs = typeof rule.getAttrs === "function" ? rule.getAttrs(dom) : (rule.attrs ?? {});
      const align = dom.style.textAlign;
      return attrs === false ? false : { ...attrs, alignment: /^(left|center|right)$/.test(align) ? align : null };
    },
  }));

export const pastedCells = [
  tableCellSchema.extendSchema((prev) => (ctx) => ({ ...prev(ctx), parseDOM: said(prev(ctx).parseDOM as TagParseRule[]) })),
  tableHeaderSchema.extendSchema((prev) => (ctx) => ({ ...prev(ctx), parseDOM: said(prev(ctx).parseDOM as TagParseRule[]) })),
].flat();
