// A small drawing of each kind of chart. The first column is in the accent colour and what stands beside it in grey, as the slides draw them.

import type { JSX, ReactNode } from "react";

import type { ChartShape } from "../panels/format/composites/chart-shape.ts";

const FLOOR = 31;

/** A bar that stands `up` above the floor and is `h` tall. */
const Bar = ({ x, h, up = 0, w = 6, second = false }: { x: number; h: number; up?: number; w?: number; second?: boolean }): JSX.Element => <rect className={second ? "is-second" : "is-first"} x={x} y={FLOOR - up - h} width={w} height={h} rx={0.8} />;
const Line = ({ points, second = false }: { points: string; second?: boolean }): JSX.Element => <polyline className={second ? "is-second-line" : "is-first-line"} points={points} />;
const Area = ({ points, second = false }: { points: string; second?: boolean }): JSX.Element => <polygon className={second ? "is-second" : "is-first"} points={points} />;

/** A slice of a circle round the middle, from one share of it to another; with a hole it is a piece of a ring. */
function Slice({ from, to, hole, tone }: { from: number; to: number; hole: number; tone: string }): JSX.Element {
  const at = (share: number, r: number): string => `${(28 + r * Math.sin(share * 2 * Math.PI)).toFixed(2)} ${(18 - r * Math.cos(share * 2 * Math.PI)).toFixed(2)}`;
  const big = to - from > 0.5 ? 1 : 0;
  return <path className={tone} d={`M ${at(from, 14)} A 14 14 0 ${big} 1 ${at(to, 14)} L ${at(to, hole)} ${hole > 0 ? `A ${hole} ${hole} 0 ${big} 0 ${at(from, hole)}` : ""} Z`} />;
}
const round = (hole: number): ReactNode => (
  <>
    <Slice from={0} to={0.42} hole={hole} tone="is-first" />
    <Slice from={0.42} to={0.74} hole={hole} tone="is-second" />
    <Slice from={0.74} to={1} hole={hole} tone="is-third" />
  </>
);

const DRAWN: Readonly<Record<ChartShape, ReactNode>> = {
  column: (
    <>
      <Bar x={6} h={14} />
      <Bar x={12.5} h={10} second />
      <Bar x={22} h={22} />
      <Bar x={28.5} h={15} second />
      <Bar x={38} h={18} />
      <Bar x={44.5} h={24} second />
    </>
  ),
  stackedColumn: (
    <>
      <Bar x={9} h={10} w={9} />
      <Bar x={9} h={6} up={10} w={9} second />
      <Bar x={23.5} h={14} w={9} />
      <Bar x={23.5} h={10} up={14} w={9} second />
      <Bar x={38} h={12} w={9} />
      <Bar x={38} h={6} up={12} w={9} second />
    </>
  ),
  line: (
    <>
      <Line points="6,24 18,20 30,24 50,16" second />
      <Line points="6,20 18,11 30,16 50,6" />
    </>
  ),
  area: <Area points="6,31 6,20 18,11 30,16 50,6 50,31" />,
  stackedArea: (
    <>
      <Area points="6,31 6,15 18,8 30,11 50,4 50,31" second />
      <Area points="6,31 6,23 18,18 30,21 50,15 50,31" />
    </>
  ),
  pie: round(0),
  doughnut: round(7),
  scatter: (
    <>
      {[[9, 25], [15, 21], [20, 23], [26, 15], [33, 17], [39, 10], [47, 7]].map(([x, y]) => (
        <circle key={x} className="is-first" cx={x} cy={y} r={2.4} />
      ))}
    </>
  ),
  combo: (
    <>
      <Bar x={7} h={12} w={8} second />
      <Bar x={19} h={17} w={8} second />
      <Bar x={31} h={14} w={8} second />
      <Bar x={43} h={21} w={8} second />
      <Line points="11,15 23,9 35,12 47,5" />
    </>
  ),
};

/** The kind of chart, drawn small. */
export const ChartPicture = ({ shape }: { shape: ChartShape }): JSX.Element => (
  <svg className="ks-mk-drawn" viewBox="0 0 56 36" width={56} height={36}>
    {shape === "pie" || shape === "doughnut" ? null : <line className="is-floor" x1={3} x2={53} y1={31.5} y2={31.5} />}
    {DRAWN[shape]}
  </svg>
);
