// The drawings of a chart, each a small SVG in the window's own colours and
// text sizes. Its size is given in pixels, so its words never stretch.

import { scaleOf, slotOf, totalsOf, type Drawing, type Scale } from "../../data/chart";
import { cut, widthOf } from "./chart-text";

export const HEIGHT = 200;
const TOP = 18;
const FOOT = 22;
const THICK = 24;

export interface MarksProps {
  drawing: Drawing;
  width: number;
  /** The place under the pointer or the keys. */
  active: number | null;
  say(value: number): string;
  /** How high the drawing is; `HEIGHT` when absent. */
  height?: number | undefined;
  /** The series stand on one another. */
  stacked?: boolean | undefined;
  /** A line has what is under it filled. */
  area?: boolean | undefined;
}

interface FrameProps extends MarksProps {
  scale: Scale;
  left: number;
  right: number;
  /** Each value stands on its mark, so the lines behind it would only repeat it. */
  bare?: boolean;
}

/** How high `value` stands. */
const heightOf = (scale: Scale, height = HEIGHT) => (value: number) => TOP + (height - TOP - FOOT) * (1 - (value - scale.min) / (scale.max - scale.min));

/** A step of the axis: its number without the unit, which stands with the values. */
const step = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 6, notation: Math.abs(value) >= 10_000 ? "compact" : "standard" });

const axisRoom = (scale: Scale) => Math.ceil(Math.max(...scale.ticks.map((t) => widthOf(step(t))))) + 8;

/** The lines behind the marks, the numbers beside them and the names under them. */
function Frame({ drawing, width, height = HEIGHT, active, scale, left, right, bare = false }: FrameProps) {
  const y = heightOf(scale, height);
  const band = (width - left - right) / drawing.labels.length;
  const widest = Math.max(...drawing.labels.map((l) => widthOf(l.short)));
  // Names that do not fit are cut while something of them is left to read; else every second or third is written.
  const every = widest + 8 <= band || (!drawing.time && band >= 44) ? 1 : Math.ceil((Math.min(widest, 90) + 12) / band);
  return (
    <>
      {active !== null && <rect className="kasten-w-chart-band" x={left + active * band} y={TOP - 6} width={band} height={height - TOP - FOOT + 6} rx={4} />}
      {!bare &&
        scale.ticks.map((tick) => (
          <g key={tick}>
            {tick !== 0 && <line className="kasten-w-chart-line" x1={left} x2={width - right} y1={Math.round(y(tick)) + 0.5} y2={Math.round(y(tick)) + 0.5} />}
            <text className="kasten-w-chart-tick" x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end">
              {step(tick)}
            </text>
          </g>
        ))}
      {drawing.labels.map((label, i) => {
        if (i % every !== 0) return null;
        const words = cut(label.short, every === 1 ? Math.max(band - 6, 20) : 90);
        // The first and the last name stay inside the drawing.
        const half = widthOf(words) / 2;
        const x = Math.min(width - half, Math.max(half, left + (i + 0.5) * band));
        return (
          <text key={i} className="kasten-w-chart-name" x={x} y={height - 6} textAnchor="middle">
            {words !== label.full && <title>{label.full}</title>}
            {words}
          </text>
        );
      })}
    </>
  );
}

/** The zero line, over the marks that begin on it. */
const Ground = ({ scale, left, to, height }: { scale: Scale; left: number; to: number; height?: number | undefined }) => {
  const y = Math.round(heightOf(scale, height)(Math.max(scale.min, Math.min(scale.max, 0)))) + 0.5;
  return <line className="kasten-w-chart-ground" x1={left} x2={to} y1={y} y2={y} />;
};

const valuesOf = (drawing: Drawing, stacked = false) => (stacked ? totalsOf(drawing) : drawing.series.flatMap((s) => s.values)).filter((v): v is number => v !== null);

/** Where the marks begin and end between the numbers beside them. */
interface Layout {
  scale: Scale;
  left: number;
  right: number;
}

export function barLayout(drawing: Drawing, width: number, say: MarksProps["say"], stacked = false): Layout & { bare: boolean } {
  const { labels, series } = drawing;
  const values = valuesOf(drawing, stacked);
  const scale = scaleOf(values, true);
  // One series whose numbers fit over their bars needs no axis beside it.
  const bare = (stacked || series.length === 1) && labels.length <= 14 && values.every((v) => widthOf(say(v)) + 4 <= width / labels.length);
  return { scale, bare, left: bare ? 0 : axisRoom(scale), right: 0 };
}

/** `ends` is what stands at the end of each line: its name, or the last value of a single one. */
export function lineLayout(drawing: Drawing, width: number, say: MarksProps["say"], area = false, stacked = false): Layout & { ends: string[] } {
  const { series } = drawing;
  // What is filled says how much there is, so it begins at nothing.
  const scale = scaleOf(valuesOf(drawing, stacked), area);
  const named = !area && endNames(drawing, width);
  const ends = series.map((s) => (named ? cut(s.name, 120) : series.length === 1 && lastOf(s.values) >= 0 ? say(s.values[lastOf(s.values)]!) : ""));
  return { scale, ends, left: axisRoom(scale), right: Math.ceil(Math.max(6, ...ends.map((e) => (e ? widthOf(e) + 10 : 0)))) };
}

/** A bar from the zero line, its far end rounded. */
function barPath(x: number, w: number, from: number, to: number): string {
  const r = Math.min(4, w / 2, Math.abs(to - from));
  const s = to < from ? 1 : -1;
  return `M${x} ${from}V${to + s * r}Q${x} ${to} ${x + r} ${to}H${x + w - r}Q${x + w} ${to} ${x + w} ${to + s * r}V${from}Z`;
}

export function Bars(props: MarksProps) {
  const { drawing, width, height, say, stacked = false } = props;
  const { labels, series } = drawing;
  const { scale, left, bare } = barLayout(drawing, width, say, stacked);
  const band = (width - left) / labels.length;
  const across = stacked ? 1 : series.length;
  const gap = across > 1 && band / across > 5 ? 2 : 0;
  const group = Math.min(band * 0.72, across * THICK + (across - 1) * gap);
  const w = Math.max(1, (group - (across - 1) * gap) / across);
  const y = heightOf(scale, height);
  return (
    <>
      <Frame {...props} scale={scale} left={left} right={0} bare={bare} />
      {stacked ? (
        <Stacks {...props} y={y} x={(i) => left + (i + 0.5) * band - w / 2} w={w} bare={bare} />
      ) : (
        series.map((s, at) =>
          s.values.map((value, i) => {
            if (value === null) return null;
            const x = left + (i + 0.5) * band - group / 2 + at * (w + gap);
            return (
              <g key={`${at}:${i}`} className={`kasten-w-s${slotOf(s, at)}`}>
                {value !== 0 && <path className="kasten-w-chart-fill" d={barPath(x, w, y(0), y(value))} />}
                {bare && (
                  <text className="kasten-w-chart-value" x={x + w / 2} y={value < 0 ? y(value) + 13 : y(value) - 5} textAnchor="middle">
                    {say(value)}
                  </text>
                )}
              </g>
            );
          }),
        )
      )}
      <Ground scale={scale} left={left} to={width} height={height} />
    </>
  );
}

interface StacksProps extends MarksProps {
  y(value: number): number;
  x(place: number): number;
  w: number;
  bare: boolean;
}

/** Bars whose parts stand on one another, a thin gap between them and the whole written over them. */
function Stacks({ drawing, say, y, x, w, bare }: StacksProps) {
  const { labels, series } = drawing;
  const totals = totalsOf(drawing);
  return labels.map((_, i) => {
    const top = series.reduce((last, s, at) => ((s.values[i] ?? 0) > 0 ? at : last), -1);
    let from = 0;
    return (
      <g key={i}>
        {series.map((s, at) => {
          const value = s.values[i] ?? 0;
          if (value === 0) return null;
          const low = y(from);
          from += value;
          const high = y(from);
          // A part too thin for the gap keeps a pixel to be seen by.
          const foot = low === y(0) ? low : low - Math.min(2, Math.max(0, low - high - 1));
          return <path key={at} className={`kasten-w-chart-fill kasten-w-s${slotOf(s, at)}`} d={at === top ? barPath(x(i), w, foot, high) : `M${x(i)} ${foot}V${high}h${w}V${foot}Z`} />;
        })}
        {bare && totals[i] !== null && (
          <text className="kasten-w-chart-value" x={x(i) + w / 2} y={y(totals[i]!) - 5} textAnchor="middle">
            {say(totals[i]!)}
          </text>
        )}
      </g>
    );
  });
}

/** Whether bars lie better on their side: one series with names too long to stand under them. */
export function liesDown({ labels, series, time }: Drawing, width: number): boolean {
  const longest = Math.max(...labels.map((l) => widthOf(l.short)));
  return !time && series.length === 1 && labels.length <= 13 && series[0]!.values.every((v) => (v ?? 0) >= 0) && longest + 6 > width / labels.length;
}

/** How high one name's row of lying bars is; `across` bars side by side need more. */
export const lyingRow = (count: number, across = 1): number => (across > 1 ? across * 12 + 10 : Math.max(24, Math.min(34, Math.floor(HEIGHT / count))));

/** Bars on their side, the name before each and its number after it. */
export function LyingBars({ drawing, width, active, say, stacked = false }: MarksProps) {
  const { labels, series } = drawing;
  const across = stacked ? 1 : series.length;
  const totals = stacked ? totalsOf(drawing) : null;
  const row = lyingRow(labels.length, across);
  const thick = across > 1 ? 10 : Math.min(16, row - 10);
  const names = Math.min(width * 0.4, Math.max(...labels.map((l) => widthOf(l.short))) + 10);
  const ends = valuesOf(drawing, stacked);
  const numbers = Math.max(0, ...ends.map((v) => widthOf(say(v)))) + 8;
  const room = Math.max(8, width - names - numbers);
  // Below nothing there is no room on this side: it is written, not drawn.
  const most = Math.max(0, ...ends) || 1;
  const long = (value: number | null) => (Math.max(0, value ?? 0) / most) * room;
  const path = (x: number, y: number, w: number, round: boolean) => {
    const r = round ? Math.min(4, w) : 0;
    return `M${x} ${y}h${w - r}q${r} 0 ${r} ${r}v${thick - 2 * r}q0 ${r} ${-r} ${r}h${r - w}Z`;
  };
  return labels.map((label, i) => {
    const middle = (i + 0.5) * row;
    const words = cut(label.short, names - 10);
    const last = series.reduce((found, s, at) => ((s.values[i] ?? 0) > 0 ? at : found), -1);
    let from = names;
    return (
      <g key={i}>
        {active === i && <rect className="kasten-w-chart-band" x={0} y={i * row} width={width} height={row} rx={4} />}
        <text className="kasten-w-chart-name" x={names - 10} y={middle} dy="0.35em" textAnchor="end">
          {words !== label.full && <title>{label.full}</title>}
          {words}
        </text>
        {series.map((s, at) => {
          const value = s.values[i] ?? null;
          if (value === null || (stacked && value === 0)) return null;
          const w = long(value);
          const top = across > 1 ? middle - (across * 12 - 2) / 2 + at * 12 : middle - thick / 2;
          const x = stacked ? from : names;
          if (stacked) from += w;
          return (
            <g key={at} className={`kasten-w-s${slotOf(s, at)}`}>
              {w > 0 && <path className="kasten-w-chart-fill" d={path(x, top, stacked && at !== last ? Math.max(1, w - 2) : w, !stacked || at === last)} />}
              {!stacked && (
                <text className="kasten-w-chart-value" x={names + w + 6} y={top + thick / 2} dy="0.35em">
                  {say(value)}
                </text>
              )}
            </g>
          );
        })}
        {totals && totals[i] !== null && (
          <text className="kasten-w-chart-value" x={names + long(totals[i]!) + 6} y={middle} dy="0.35em">
            {say(totals[i]!)}
          </text>
        )}
      </g>
    );
  });
}

const lastOf = (values: readonly (number | null)[]) => values.reduce<number>((last, v, i) => (v === null ? last : i), -1);

/** The names at the ends of the lines, when each has room beside its own; else the names stand over the chart. */
export function endNames(drawing: Drawing, width: number): boolean {
  const { series, labels } = drawing;
  if (series.length < 2 || series.length > 4 || width < 340) return false;
  const y = heightOf(scaleOf(valuesOf(drawing), false));
  if (series.some((s) => lastOf(s.values) !== labels.length - 1)) return false;
  const ends = series.map((s) => y(s.values.at(-1)!)).sort((a, b) => a - b);
  return ends.every((end, i) => i === 0 || end - ends[i - 1]! >= 16);
}

export function Lines(props: MarksProps) {
  const { drawing, width, height, active, say, area = false, stacked = false } = props;
  const { labels, series } = drawing;
  const { scale, ends, left, right } = lineLayout(drawing, width, say, area, stacked);
  const named = series.length > 1;
  const y = heightOf(scale, height);
  const band = (width - left - right) / labels.length;
  const x = (i: number) => left + (i + 0.5) * band;
  // Where each series begins: on the ones before it, or at nothing.
  const under: number[][] = [];
  const base = labels.map(() => 0);
  for (const s of series) {
    under.push([...base]);
    if (stacked) s.values.forEach((v, i) => (base[i]! += v ?? 0));
  }
  return (
    <>
      <Frame {...props} scale={scale} left={left} right={right} />
      {scale.min <= 0 && <Ground scale={scale} left={left} to={width - right} height={height} />}
      {series.map((s, at) => {
        const last = lastOf(s.values);
        const high = (i: number): number | null => (stacked ? under[at]![i]! + (s.values[i] ?? 0) : (s.values[i] ?? null));
        // A gap in the values is a gap in the line.
        const drawn = labels.map((_, i) => high(i));
        const path = drawn.map((v, i) => (v === null ? "" : `${i > 0 && drawn[i - 1] !== null ? "L" : "M"}${x(i)} ${y(v)}`)).join("");
        const alone = drawn.map((v, i) => v !== null && (drawn[i - 1] ?? null) === null && (drawn[i + 1] ?? null) === null);
        return (
          <g key={at} className={`kasten-w-s${slotOf(s, at)}`}>
            {area && <path className="kasten-w-chart-area" d={runs(drawn).map((run) => `M${run.map((i) => `${x(i)} ${y(drawn[i]!)}`).join("L")}L${[...run].reverse().map((i) => `${x(i)} ${y(under[at]![i]!)}`).join("L")}Z`).join("")} />}
            <path className="kasten-w-chart-stroke" d={path} />
            {drawn.map((v, i) => v !== null && (i === last || i === active || alone[i]) && <circle key={i} className="kasten-w-chart-dot" cx={x(i)} cy={y(v)} r={4} />)}
            {last >= 0 && ends[at] && (
              <text className={named ? "kasten-w-chart-name" : "kasten-w-chart-value"} x={x(last) + 9} y={y(high(last)!)} dy="0.35em">
                {ends[at] !== s.name && named && <title>{s.name}</title>}
                {ends[at]}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

/** The places that follow one another without a gap. */
function runs(values: readonly (number | null)[]): number[][] {
  const out: number[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (i > 0 && values[i - 1] !== null) out.at(-1)!.push(i);
    else out.push([i]);
  });
  return out;
}

export const PIE = 168;

/** `hole` is how much of the middle stays free, from 0 to 1. `onPoint` hears where the pointer is, and `now` that it is pressed there. */
export function Slices({ drawing, active, onPoint, hole = 0 }: { drawing: Drawing; active: number | null; onPoint?(at: number, now?: boolean): void; hole?: number }) {
  const values = drawing.series[0]!.values.map((v) => v ?? 0);
  const whole = values.reduce((a, b) => a + b, 0);
  const r = PIE / 2 - 2;
  const at = (part: number, far = r) => `${PIE / 2 + far * Math.sin(part * 2 * Math.PI)} ${PIE / 2 - far * Math.cos(part * 2 * Math.PI)}`;
  const inner = r * hole;
  let from = 0;
  return values.map((value, i) => {
    const start = from;
    from += value / whole;
    if (value === 0) return null;
    const slice = { onPointerEnter: () => onPoint?.(i), onPointerDown: () => onPoint?.(i, true), className: `kasten-w-chart-slice kasten-w-s${i}${active !== null && active !== i ? " is-behind" : ""}` };
    // An arc all the way round begins where it ends, and would draw nothing.
    if (value === whole) {
      const round = (far: number) => `M${PIE / 2} ${PIE / 2 - far}a${far} ${far} 0 1 1 0 ${far * 2}a${far} ${far} 0 1 1 0 ${-far * 2}Z`;
      return <path key={i} {...slice} fillRule="evenodd" d={round(r) + (inner > 0 ? round(inner) : "")} />;
    }
    const wide = value / whole > 0.5 ? 1 : 0;
    const back = inner > 0 ? `L${at(from, inner)}A${inner} ${inner} 0 ${wide} 0 ${at(start, inner)}Z` : `L${PIE / 2} ${PIE / 2}Z`;
    return <path key={i} {...slice} d={`M${at(start)}A${r} ${r} 0 ${wide} 1 ${at(from)}${back}`} />;
  });
}
