// The bar for the cards picked in the Card Library: the one for pages picked
// anywhere (features/pick/PagesBar.tsx), with the tags' own colours.

import "../pages/editor/styles/tokens.css";

import { useMemo } from "react";

import { PagesBar } from "../pick/PagesBar";
import type { Row } from "./filters";

export interface BulkBarProps {
  /** The picked cards, in the order shown. */
  rows: readonly Row[];
  /** How many cards match in all, for "Pick all". */
  shown: number;
  /** Tag schema colours, by lower-case tag. */
  tagColors: Record<string, string>;
  onSelectAll(): void;
  onClear(): void;
  /** After an action: the pick goes and the counts reload. */
  onDone(): void;
}

export function BulkBar({ rows, shown, tagColors, onSelectAll, onClear, onDone }: BulkBarProps) {
  const notes = useMemo(() => rows.map((row) => row.note), [rows]);
  return <PagesBar rows={notes} total={shown} noun="card" tagColors={tagColors} onPickAll={onSelectAll} onClear={onClear} onDone={onDone} />;
}
