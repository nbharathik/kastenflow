// Which settings of a part are shown first, and which under "More".

import { infoOf } from "../model/table";
import type { Part } from "../model/types";

const MOST = 5;

const FIRST: Readonly<Record<string, readonly string[]>> = {
  clock: ["zone", "face", "hours", "seconds", "date"],
  counter: ["value", "goal", "step", "unit"],
  progress: ["value", "goal", "unit", "from", "project"],
  button: ["do", "text", "to", "under", "ask"],
  list: ["show", "state", "when", "project", "limit"],
  number: ["show", "state", "when", "take", "unit"],
  slider: ["value", "min", "max", "step", "unit"],
  choice: ["option", "as"],
  field: ["type", "unit", "hint", "value"],
  form: ["tag", "ask", "body", "help"],
  steps: ["step", "numbered"],
  habit: ["weeks", "goal"],
  sum: ["formula", "unit", "decimals", "size", "note"],
};

/** Rows of its own, or an answer from the vault: what matters first differs. */
const WITH_ROWS: Readonly<Record<string, readonly string[]>> = {
  chart: ["as", "columns", "row", "unit"],
  table: ["columns", "row", "calc", "total", "edit"],
};
const WITH_QUESTION: Readonly<Record<string, readonly string[]>> = {
  chart: ["as", "show", "by", "when", "take"],
  table: ["show", "state", "when", "sort", "limit"],
};
const QUESTION = ["show", "state", "when", "tag", "project", "page", "where", "by"];

export function orderOf(part: Part): { first: string[]; more: string[] } {
  const every = Object.keys(infoOf(part.kind)?.settings ?? {});
  const asks = part.settings.some(({ key }) => QUESTION.includes(key)) && !part.settings.some(({ key }) => key === "row" || key === "columns");
  const wanted = FIRST[part.kind] ?? (asks ? WITH_QUESTION : WITH_ROWS)[part.kind] ?? every.filter((key) => key !== "name");
  const first = wanted.filter((key) => every.includes(key)).slice(0, MOST);
  return { first, more: every.filter((key) => !first.includes(key)) };
}
