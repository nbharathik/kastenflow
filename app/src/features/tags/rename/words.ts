// What a tag's new name does, in plain words: before it is done, line by line,
// and for the notice afterwards. Pure, unit tested.

import type { TagRename } from "../../../lib/vault/types";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const named = (names: readonly string[]) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));

/** What follows the new name, a line each. */
export function planLines(plan: TagRename): string[] {
  const lines = [`${count(plan.notes, "note")} ${plan.notes === 1 ? "carries" : "carry"} the tag${plan.templates > 0 ? `, and ${count(plan.templates, "template")}` : ""}`];
  if (plan.merging) {
    lines.push(`#${plan.to} is a tag already, so the two become one`);
    if (plan.properties.length > 0) lines.push(`#${plan.to} gets the ${plan.properties.length === 1 ? "property" : "properties"} ${named(plan.properties)}`);
    if (plan.views.length > 0) lines.push(`#${plan.to} gets the ${plan.views.length === 1 ? "view" : "views"} ${named(plan.views)}`);
    if (plan.differs.length > 0) lines.push(`Both have ${named(plan.differs)}, as different types. The one of #${plan.to} holds, and the notes keep their values`);
  } else if (plan.database) lines.push("Its database, with its properties and views, goes along");
  if (plan.pages > 0) lines.push(`${count(plan.pages, "page")} ${plan.pages === 1 ? "shows or links" : "show or link"} to its database`);
  if (plan.collections.length > 0) lines.push(`${plan.collections.length === 1 ? "The collection" : "The collections"} ${named(plan.collections)}`);
  if (plan.projects.length > 0) lines.push(`Tables of ${named(plan.projects)}`);
  if (plan.smartPages.length > 0) lines.push(`What ${plan.smartPages.length === 1 ? "the smart page" : "the smart pages"} ${named(plan.smartPages)} ${plan.smartPages.length === 1 ? "reads" : "read"}`);
  if (plan.automations.length > 0) lines.push(`${plan.automations.length === 1 ? "The automation" : "The automations"} ${named(plan.automations)}, ${plan.automations.length === 1 ? "which stays on if it is on" : "which stay on if they are on"}`);
  if (plan.boards.length > 0) lines.push(count(plan.boards.length, "whiteboard"));
  return lines;
}

/** What was done, for the notice. */
export const doneWords = (done: TagRename): string => (done.merging ? `Merged #${done.from} into #${done.to} in ${count(done.notes, "note")}` : `Renamed #${done.from} to #${done.to} in ${count(done.notes, "note")}`);
