// The rows a table shows and a chart draws, kept up to date: the part's own,
// a table of the page, or what its question finds.

import { useMemo, type RefObject } from "react";

import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { figure } from "../model/sums";
import { num, one } from "../model/table";
import type { Part } from "../model/types";
import { useWidget, type WidgetHost } from "../view/host";
import { tableAt } from "./page-table";
import { asks } from "./query";
import { complete, hasRows, ownRows, plainRows, rowsOfPages, rowsOfTasks, type Plain, type Rows } from "./table-rows";
import { useQuestion, type Answer } from "./use-query";

export interface Table {
  /** Where the rows come from. */
  from: "own" | "page" | "question";
  /** Null while they are read, or when there are none to be had. */
  rows: Rows | null;
  problem: string | null;
  answer: Answer;
}

const NO_ROWS: Plain = { columns: [], rows: [] };

export function useTable(part: Part, host: WidgetHost, where: RefObject<Element | null>): Table {
  const named = one(part, "table")?.trim() ?? "";
  const from = hasRows(part) ? "own" : named ? "page" : asks(part) ? "question" : "own";
  const answer = useQuestion(part, host, where, from === "question");
  // The page's text is asked for again when the page was saved.
  const saved = useWorkspace((s) => (from === "page" && host.pagePath !== null ? noteAt(s.notes, host.pagePath)?.modified : undefined));
  const inPage = useMemo(() => (from === "page" ? tableAt(host.pageBody(), named) : null), [from, host, named, saved]);
  const plain = useMemo<Plain | null>(() => {
    if (from === "own") return ownRows(part);
    if (from === "page") return inPage && plainRows(inPage.columns, inPage.rows);
    // A chart gathers what is found; it has no use for its rows.
    if (part.kind !== "table") return NO_ROWS;
    const { tasks, pages, notes, today, question } = answer;
    return tasks ? rowsOfTasks(part, tasks, notes, today) : pages ? rowsOfPages(part, pages, notes, today, question.where.map((w) => w.key)) : null;
  }, [from, part, inPage, answer]);
  const { today } = answer;
  // Another one as soon as a value the rows were worked out with has changed.
  const { outer } = useWidget();
  const rows = useMemo(() => {
    const how = { unit: one(part, "unit"), decimals: num(part, "decimals") };
    return plain && complete(part, plain, today, (value) => figure(value, how), outer);
  }, [part, plain, today, outer]);
  const problem = from === "question" ? answer.problem : from === "page" && !inPage ? (/^\d+$/.test(named) ? `This page has no table ${named}` : `There is no table under “${named}”`) : null;
  return { from, rows, problem, answer };
}
