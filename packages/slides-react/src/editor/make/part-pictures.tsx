// A small drawing of each ready-made part, in the colours the pictures of the charts have.

import type { JSX, ReactNode } from "react";

import type { BlockKind } from "../ideas/blocks.ts";

/** A line of words. */
const Words = ({ x, y, w, strong = false }: { x: number; y: number; w: number; strong?: boolean }): JSX.Element => <rect className={strong ? "is-first" : "is-second"} x={x} y={y} width={w} height={2.4} rx={1.2} />;
const Dot = ({ x, y, r = 2.6 }: { x: number; y: number; r?: number }): JSX.Element => <circle className="is-first" cx={x} cy={y} r={r} />;

const DRAWN: Readonly<Record<BlockKind, ReactNode>> = {
  agenda: [8, 15, 22, 29].map((y, i) => (
    <g key={y}>
      <Dot x={10} y={y} r={2} />
      <Words x={16} y={y - 1.2} w={[30, 24, 33, 20][i] ?? 24} />
    </g>
  )),
  timeline: (
    <>
      <line className="is-floor" x1={4} x2={52} y1={13} y2={13} />
      {[10, 23, 36, 49].map((x) => (
        <g key={x}>
          <Dot x={x} y={13} />
          <Words x={x - 4.5} y={20} w={9} strong />
          <Words x={x - 4.5} y={25} w={7} />
        </g>
      ))}
    </>
  ),
  steps: [10, 28, 46].map((x) => (
    <g key={x}>
      <circle className="is-first" cx={x} cy={11} r={4.6} />
      <Words x={x - 6.5} y={20} w={13} strong />
      <Words x={x - 6.5} y={25} w={11} />
    </g>
  )),
  comparison: [7, 31].map((x) => (
    <g key={x}>
      <Words x={x} y={7} w={12} strong />
      {[14, 19, 24].map((y, i) => (
        <Words key={y} x={x} y={y} w={[18, 15, 17][i] ?? 15} />
      ))}
    </g>
  )),
  "two-by-two": (
    <>
      <line className="is-floor" x1={28} x2={28} y1={4} y2={32} />
      <line className="is-floor" x1={6} x2={50} y1={18} y2={18} />
      {[[9, 8], [33, 8], [9, 22], [33, 22]].map(([x = 0, y = 0]) => (
        <g key={`${x}-${y}`}>
          <Words x={x} y={y} w={9} strong />
          <Words x={x} y={y + 4.6} w={14} />
        </g>
      ))}
    </>
  ),
  team: [11, 28, 45].map((x) => (
    <g key={x}>
      <circle className="is-second" cx={x} cy={12} r={5.6} />
      <Words x={x - 5.5} y={21} w={11} strong />
      <Words x={x - 4} y={26} w={8} />
    </g>
  )),
  quote: (
    <>
      <path className="is-first" d="M9 16c0-4 2-7 6-8l.8 1.6c-2 .8-3 2.2-3.1 3.9h2.800V19H9zm8.5 0c0-4 2-7 6-8l.8 1.6c-2 .8-3 2.2-3.1 3.9h2.800V19h-6.5z" />
      <Words x={28} y={9} w={20} />
      <Words x={28} y={14} w={17} />
      <Words x={9} y={25} w={14} />
    </>
  ),
  "key-number": (
    <>
      <text className="is-first" x={28} y={22} textAnchor="middle" fontSize={19} fontWeight={700}>
        42
      </text>
      <Words x={17} y={27} w={22} />
    </>
  ),
};

/** The part, drawn small. */
export const PartPicture = ({ kind }: { kind: BlockKind }): JSX.Element => (
  <svg className="ks-mk-drawn" viewBox="0 0 56 36" width={56} height={36}>
    {DRAWN[kind]}
  </svg>
);
