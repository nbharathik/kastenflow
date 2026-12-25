// Bars, a line or a pie, from the part's own rows, a table of the page or of
// the widget, or what a question finds. Each value can be read without the
// pointer: on its mark, with the arrow keys, and in a table for screen readers.

import "./data.css";

import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { drawingOfGroups, drawingOfRows, fitsPie, share, type Drawing } from "../../data/chart";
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
import { barLayout, Bars, endNames, HEIGHT, liesDown, lineLayout, Lines, LyingBars, lyingRow, PIE, Slices } from "./ChartMarks";
import { Quiet } from "./live-bits";
import { takeProblem } from "./Number";
import { Title } from "./Title";

/** The element's width, known before the first painting; `usual` where it cannot be measured. */
function useWidth(ref: RefObject<HTMLElement | null>, usual = 600): number {
  const [width, setWidth] = useState(usual);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const take = (now: number) => now > 0 && setWidth(Math.floor(now));
    take(el.clientWidth);
    const watch = new ResizeObserver(([entry]) => take(entry?.contentRect.width ?? 0));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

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
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [picked, setPicked] = useState<{ at: number; byKey: boolean } | null>(null);
  const { labels, series } = drawing;
  const active = picked && picked.at < labels.length ? picked.at : null;
  const unit = one(part, "unit");
  const say = (value: number | null | undefined) => (value === null || value === undefined ? "–" : figure(value, { unit }));

  const as = pick(part, "as");
  const pie = as === "pie" && fitsPie(drawing);
  const line = as === "line";
  const lying = !pie && !line && liesDown(drawing, width);
  const height = lying ? lyingRow(labels.length) * labels.length : HEIGHT;
  const marks = { drawing, width, active, say };
  const whole = pie ? series[0]!.values.reduce<number>((sum, v) => sum + (v ?? 0), 0) : 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const last = labels.length - 1;
    const next = { ArrowRight: (active ?? -1) + 1, ArrowDown: (active ?? -1) + 1, ArrowLeft: (active ?? last + 1) - 1, ArrowUp: (active ?? last + 1) - 1, Home: 0, End: last }[e.key];
    if (next !== undefined) setPicked({ at: Math.max(0, Math.min(last, next)), byKey: true });
    else if (e.key === "Escape" && active !== null) setPicked(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** The place under the pointer: anywhere over or under its marks counts. */
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    let at: number;
    if (lying) at = Math.floor((e.clientY - rect.top) / lyingRow(labels.length));
    else {
      const { left, right } = (line ? lineLayout : barLayout)(drawing, width, say);
      at = Math.floor(((e.clientX - rect.left - left) / (width - left - right)) * labels.length);
    }
    const to = Math.max(0, Math.min(labels.length - 1, at));
    if (to !== active || picked?.byKey) setPicked({ at: to, byKey: false });
  };
  const leave = () => setPicked((was) => (was?.byKey ? was : null));

  const title = part.title || "Chart";
  return (
    <>
      {!pie && series.length > 1 && !(line && endNames(drawing, width)) && (
        <ul className="kasten-w-chart-legend" aria-hidden="true">
          {series.map((s, i) => (
            <li key={i} className={`kasten-w-s${i}`} title={s.name}>
              <span className={`kasten-w-chart-key${line ? " is-line" : ""}`} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={box}
        className={`kasten-w-chart-plot${pie ? " is-pie" : ""}`}
        tabIndex={0}
        role="group"
        aria-label={`${title}, ${labels.length} ${labels.length === 1 ? "value" : "values"}. The arrow keys go through them`}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        onPointerLeave={leave}
      >
        {pie ? (
          <>
            <svg width={PIE} height={PIE} aria-hidden="true">
              <Slices drawing={drawing} active={active} onActive={(at) => setPicked(at === null ? null : { at, byKey: false })} />
            </svg>
            <ul className="kasten-w-chart-parts" aria-hidden="true">
              {labels.map((label, i) => (
                <li key={i} className={`kasten-w-s${i}${active === i ? " is-active" : ""}`} onPointerEnter={() => setPicked({ at: i, byKey: false })}>
                  <span className="kasten-w-chart-key" />
                  <span className="kasten-w-chart-part-name" title={label.full}>
                    {label.short}
                  </span>
                  <span className="kasten-w-chart-part-value">{say(series[0]!.values[i])}</span>
                  <span className="kasten-w-chart-share">{share(series[0]!.values[i] ?? 0, whole)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <svg width={width} height={height} aria-hidden="true" onPointerMove={onPointerMove} onPointerDown={onPointerMove}>
            {line ? <Lines {...marks} /> : lying ? <LyingBars {...marks} /> : <Bars {...marks} />}
          </svg>
        )}
      </div>
      <p className="kasten-w-chart-said" aria-live={picked?.byKey ? "polite" : "off"}>
        {active === null ? (
          drawing.note
        ) : (
          <>
            <span>{labels[active]!.full || "No name"}</span>
            {series.map((s, i) => (
              <span key={i} className={`kasten-w-s${i}`}>
                {series.length > 1 && <span className="kasten-w-chart-key is-line" aria-hidden="true" />}
                {series.length > 1 && `${s.name} `}
                <strong>{say(s.values[active])}</strong>
                {pie && ` (${share(s.values[active] ?? 0, whole)})`}
              </span>
            ))}
          </>
        )}
      </p>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            {series.map((s, i) => (
              <th key={i} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, at) => (
            <tr key={at}>
              <th scope="row">{label.full}</th>
              {series.map((s, i) => (
                <td key={i}>{say(s.values[at])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
