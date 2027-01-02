// The diagrams a person can start from, as Mermaid text, each with a small drawing of it.

import type { JSX, ReactNode } from "react";

import { SAMPLE_MERMAID } from "../media/mermaid.ts";

export type DiagramKind = "process" | "decision" | "cycle" | "tree";

const Box = ({ x, y, w = 11, h = 7, second = false }: { x: number; y: number; w?: number; h?: number; second?: boolean }): JSX.Element => <rect className={second ? "is-second" : "is-first"} x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1.6} />;
const Arrow = ({ d }: { d: string }): JSX.Element => <path className="is-arrow" d={d} />;

export const DIAGRAMS: Readonly<Record<DiagramKind, { label: string; source: string; drawn: ReactNode }>> = {
  process: {
    label: "Process",
    source: ["flowchart LR", "  A[Collect] --> B[Clean]", "  B --> C[Analyse]", "  C --> D[Present]"].join("\n"),
    drawn: (
      <>
        <Arrow d="M16 18h7M33.5 18h7" />
        <Box x={10} y={18} />
        <Box x={28} y={18} />
        <Box x={46} y={18} />
      </>
    ),
  },
  decision: {
    label: "Decision",
    source: SAMPLE_MERMAID,
    drawn: (
      <>
        <Arrow d="M15 18h6M33 15l6-5M33 21l6 5" />
        <Box x={9} y={18} />
        <path className="is-first" d="M28 11l7 7-7 7-7-7z" />
        <Box x={46} y={9} second />
        <Box x={46} y={27} second />
      </>
    ),
  },
  cycle: {
    label: "Cycle",
    source: ["flowchart LR", "  A[Plan] --> B[Do]", "  B --> C[Check]", "  C --> D[Act]", "  D --> A"].join("\n"),
    drawn: (
      <>
        <Arrow d="M21 8h13M42 13v9M35 28H22M14 23v-9" />
        <Box x={14} y={8} />
        <Box x={42} y={8} />
        <Box x={42} y={28} />
        <Box x={14} y={28} />
      </>
    ),
  },
  tree: {
    label: "Tree",
    source: ["flowchart TD", "  A[Whole] --> B[First part]", "  A --> C[Second part]", "  B --> D[One]", "  B --> E[Two]", "  C --> F[Three]"].join("\n"),
    drawn: (
      <>
        <Arrow d="M25 12l-9 11M28 12v11M31 12l9 11" />
        <Box x={28} y={8} />
        <Box x={12} y={28} second />
        <Box x={28} y={28} second />
        <Box x={44} y={28} second />
      </>
    ),
  },
};

/** The diagram, drawn small. */
export const DiagramPicture = ({ kind }: { kind: DiagramKind }): JSX.Element => (
  <svg className="ks-mk-drawn" viewBox="0 0 56 36" width={56} height={36}>
    {DIAGRAMS[kind].drawn}
  </svg>
);
