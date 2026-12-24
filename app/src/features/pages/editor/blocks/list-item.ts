// A list item as Kasten makes it: the blocks inside a new one stand close
// together, so a list nested in it is written without blank lines around it. An
// item read from a file keeps the spacing the file has.

import { extendListItemSchemaForTask } from "@milkdown/kit/preset/gfm";

export const listItemSpacing = extendListItemSchemaForTask.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return { ...base, attrs: { ...base.attrs, spread: { default: false, validate: "boolean" } } };
});
