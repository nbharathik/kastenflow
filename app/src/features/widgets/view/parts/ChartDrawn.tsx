// A chart as it is drawn, for a widget and for a view of a database: marks,
// legend, the value in hand, and the numbers as a table. Each value can be read
// without the pointer: on its mark, with the arrow keys, and in the table.

import "./data.css";

import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import { REST_MS } from "../../../../lib/motion";
import { canStack, fitsPie, share, slotOf, totalsOf, type Drawing } from "../../data/chart";
import { barLayout, Bars, endNames, HEIGHT, liesDown, lineLayout, Lines, LyingBars, lyingRow, PIE, Slices, type MarksProps } from "./ChartMarks";

/** The element's width, known before the first painting; `usual` where it cannot be measured. */
function useWidth(ref: RefObject<HTMLElement | null>, usual = 600): number {
  const [width, setWidth] = useState(usual);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const take = (now: number) => now > 0 && setWidth(Math.floor(now));
    take(el.clientWidth);
    const watch = new ResizeObserver(atOnce(([entry]) => take(entry?.contentRect.width ?? 0)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

/** `bars` stand, or lie where their names are too long to stand under them. */
export type DrawnAs = "bars" | "column" | "bar" | "line" | "area" | "pie" | "ring";

interface Props {
  drawing: Drawing;
  as: DrawnAs;
  title: string;
  /** A value in words. */
  say(value: number): string;
  height?: number;
  /** Series that are parts of a whole stand on one another. */
  stack?: boolean;
  /** Opens what a value is made of: a press on its mark, or Enter. */
  onOpen?(at: number): void;
  /** The table of numbers is in sight, not only for screen readers. */
  numbers?: boolean;
  /** What the first column of the table is called. */
  nameOf?: string;
}

export const ChartDrawn = memo(function ChartDrawn({ drawing, as, title, say: words, height: tall = HEIGHT, stack = false, onOpen, numbers = false, nameOf = "Name" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [picked, setPicked] = useState<{ at: number; byKey: boolean } | null>(null);
  const { labels, series } = drawing;
  const active = picked && picked.at < labels.length ? picked.at : null;
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);
  /** The value under the pointer is read once that rests on the chart, and follows it from then on; a press reads it at once. */
  const point = (at: number, now = false) => {
    clearTimeout(rest.current);
    const read = () => setPicked({ at, byKey: false });
    if (!now && !(picked && !picked.byKey)) rest.current = setTimeout(read, REST_MS);
    else if (at !== active || picked?.byKey) read();
  };
  const say = (value: number | null | undefined) => (value === null || value === undefined ? "–" : words(value));

  const pie = (as === "pie" || as === "ring") && fitsPie(drawing);
  const area = as === "area";
  const line = as === "line" || area;
  const stacked = stack && as !== "line" && canStack(drawing);
  const lying = !pie && !line && (as === "bar" || (as === "bars" && liesDown(drawing, width)));
  const row = lyingRow(labels.length, stacked ? 1 : series.length);
  const height = lying ? row * labels.length : tall;
  const marks: MarksProps = { drawing, width, height, active, say, stacked, area };
  const totals = stacked ? totalsOf(drawing) : null;
  const whole = pie ? series[0]!.values.reduce<number>((sum, v) => sum + (v ?? 0), 0) : 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const last = labels.length - 1;
    const next = { ArrowRight: (active ?? -1) + 1, ArrowDown: (active ?? -1) + 1, ArrowLeft: (active ?? last + 1) - 1, ArrowUp: (active ?? last + 1) - 1, Home: 0, End: last }[e.key];
    if (next !== undefined) setPicked({ at: Math.max(0, Math.min(last, next)), byKey: true });
    else if (e.key === "Escape" && active !== null) setPicked(null);
    else if (onOpen && active !== null && (e.key === "Enter" || e.key === " ")) onOpen(active);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** The place under the pointer: anywhere over or under its marks counts. */
  const placeAt = (e: { currentTarget: SVGSVGElement; clientX: number; clientY: number }): number | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return null;
    let at: number;
    if (lying) at = Math.floor((e.clientY - rect.top) / row);
    else {
      const { left, right } = line ? lineLayout(drawing, width, say, area, stacked) : barLayout(drawing, width, say, stacked);
      at = Math.floor(((e.clientX - rect.left - left) / (width - left - right)) * labels.length);
    }
    return Math.max(0, Math.min(labels.length - 1, at));
  };
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const to = placeAt(e);
    if (to !== null) point(to, e.type === "pointerdown");
  };
  const leave = () => {
    clearTimeout(rest.current);
    setPicked((was) => (was?.byKey ? was : null));
  };

  return (
    <>
      {!pie && series.length > 1 && !(line && !area && endNames(drawing, width)) && (
        <ul className="kasten-w-chart-legend" aria-hidden="true">
          {series.map((s, i) => (
            <li key={i} className={`kasten-w-s${slotOf(s, i)}`} title={s.name}>
              <span className={`kasten-w-chart-key${line && !area ? " is-line" : ""}`} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={box}
        className={`kasten-w-chart-plot${pie ? " is-pie" : ""}${onOpen ? " opens" : ""}`}
        tabIndex={0}
        role="group"
        aria-label={`${title}, ${labels.length} ${labels.length === 1 ? "value" : "values"}. The arrow keys go through them${onOpen ? ", Enter shows its pages" : ""}`}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        onPointerLeave={leave}
      >
        {pie ? (
          <>
            <svg width={PIE} height={PIE} aria-hidden="true" onClick={() => active !== null && onOpen?.(active)}>
              {as === "ring" && (
                <text className="kasten-w-chart-whole" x={PIE / 2} y={PIE / 2} dy="0.35em" textAnchor="middle">
                  {say(whole)}
                </text>
              )}
              <Slices drawing={drawing} active={active} hole={as === "ring" ? 0.62 : 0} onPoint={point} />
            </svg>
            <ul className="kasten-w-chart-parts" aria-hidden="true">
              {labels.map((label, i) => (
                <li key={i} className={`kasten-w-s${i}${active === i ? " is-active" : ""}`} onPointerEnter={() => point(i)} onPointerDown={() => point(i, true)} onClick={() => onOpen?.(i)}>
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
          <svg width={width} height={height} aria-hidden="true" onPointerMove={onPointer} onPointerDown={onPointer} onClick={(e) => onOpen && onOpen(placeAt(e) ?? 0)}>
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
              <span key={i} className={`kasten-w-s${slotOf(s, i)}`}>
                {series.length > 1 && <span className="kasten-w-chart-key is-line" aria-hidden="true" />}
                {series.length > 1 && `${s.name} `}
                <strong>{say(s.values[active])}</strong>
                {pie && ` (${share(s.values[active] ?? 0, whole)})`}
              </span>
            ))}
            {totals && series.length > 1 && (
              <span>
                All <strong>{say(totals[active])}</strong>
              </span>
            )}
          </>
        )}
      </p>
      <table className={numbers ? "kasten-w-table kasten-w-chart-numbers" : "sr-only kasten-w-chart-numbers"}>
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            <th scope="col">{nameOf}</th>
            {series.map((s, i) => (
              <th key={i} scope="col" className="is-number">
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
                <td key={i} className="is-number">{say(s.values[at])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
});
