// Bars, a line or a pie, from the part's own rows, a table of the page or of
// the widget, or what a question finds. Each value can be read without the
// pointer: on its mark, with the arrow keys, and in a table for screen readers.

import "./data.css";

import { memo, useMemo, useRef } from "react";

import { drawingOfGroups, drawingOfRows, type Drawing } from "../../data/chart";
import { groupsOf } from "../../data/groups";
import type { Take } from "../../data/numbers";
import { nothing, spanOf } from "../../data/query";
import { hasRows } from "../../data/table-rows";
import { useTable, type Table } from "../../data/use-table";
import { namesOf, slug } from "../../model/names";
import { figure } from "../../model/sums";
import { one, pick } from "../../model/table";
import type { Part } from "../../model/types";
import { useWidget, type PartProps } from "../host";
import { ChartDrawn } from "./ChartDrawn";
import { Quiet } from "./live-bits";
import { takeProblem } from "./Number";
import { Title } from "./Title";

/** What to draw, or the one line that says what is missing; both null while it is read. */
function drawingOf(part: Part, table: Table): { drawing: Drawing | null; problem: string | null } {
  const none = (problem: string | null) => ({ drawing: null, problem });
  if (table.problem) return none(table.problem);
  if (table.from !== "question") {
    if (!table.rows || table.rows.rows.length === 0) return none("Nothing to draw yet: it has no rows");
    const drawing = drawingOfRows(table.rows);
    return drawing.series.length > 0 ? { drawing, problem: null } : none("Nothing to draw: no column after the first has numbers");
  }
  const { items, question, notes, today, weekStart } = table.answer;
  const take = (pick(part, "take") as Take | undefined) ?? "count";
  const property = one(part, "property")?.trim() || null;
  const wrong = takeProblem(take, property);
  if (wrong) return none(wrong);
  if (!items) return none(null);
  if (items.length === 0) return none(nothing(question));
  const span = spanOf(question, today, weekStart);
  const by = one(part, "by")?.trim() || (span ? "day" : "project");
  const grouped = groupsOf(items, { by, take, property, span, today, weekStart, tag: question.tag }, notes);
  if (grouped.groups.length === 0) return none(`Nothing to draw: ${grouped.note ?? "none of them has a day"}`);
  if (grouped.groups.every((g) => g.value === null)) return none(`No page here has a number in “${property}”`);
  return { drawing: drawingOfGroups(grouped, take === "count" ? (question.show === "tasks" ? "Tasks" : "Pages") : property!), problem: null };
}

export const ChartPart = memo(function ChartPart({ part }: PartProps) {
  const scope = useWidget();
  const root = useRef<HTMLDivElement>(null);
  // A table of the same widget goes before one of the page.
  const named = hasRows(part) ? "" : slug(one(part, "table") ?? "");
  const beside = named ? namesOf(scope.root).get(named) : undefined;
  const table = useTable(beside?.kind === "table" ? beside : part, scope.host, root);
  const { drawing, problem } = useMemo(() => drawingOf(part, table), [part, table.from, table.rows, table.problem, table.answer]);
  return (
    <div ref={root} className="kasten-w-chart">
      <Title text={part.title} />
      {drawing ? <Drawn part={part} drawing={drawing} /> : problem ? <Quiet>{problem}</Quiet> : <div className="kasten-w-chart-room" aria-busy="true" />}
    </div>
  );
});

function Drawn({ part, drawing }: { part: Part; drawing: Drawing }) {
  const as = pick(part, "as");
  const unit = one(part, "unit");
  return <ChartDrawn drawing={drawing} as={as === "pie" || as === "line" ? as : "bars"} title={part.title || "Chart"} say={(value) => figure(value, { unit })} />;
}
