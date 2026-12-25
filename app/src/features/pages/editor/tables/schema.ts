// A cell is aligned only when somebody said so. Milkdown takes every other one
// as aligned to the left, and the file of a new or a pasted table would then
// say `:---` in every column.

import type { NodeSchema } from "@milkdown/kit/transformer";
import type { TagParseRule } from "@milkdown/kit/prose/model";
import { tableCellSchema, tableHeaderSchema } from "@milkdown/kit/preset/gfm";

function unaligned(schema: NodeSchema): NodeSchema {
  const parseDOM = ((schema.parseDOM ?? []) as TagParseRule[]).map((rule) => ({
    ...rule,
    getAttrs(dom: HTMLElement) {
      const attrs = typeof rule.getAttrs === "function" ? rule.getAttrs(dom) : (rule.attrs ?? {});
      const align = dom.style.textAlign;
      return attrs === false ? false : { ...attrs, alignment: /^(left|center|right)$/.test(align) ? align : null };
    },
  }));
  return { ...schema, attrs: { ...schema.attrs, alignment: { ...schema.attrs?.alignment, default: null } }, parseDOM };
}

export const cellSchemas = [
  tableCellSchema.extendSchema((prev) => (ctx) => unaligned(prev(ctx))),
  tableHeaderSchema.extendSchema((prev) => (ctx) => unaligned(prev(ctx))),
].flat();
