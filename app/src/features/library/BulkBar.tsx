// The bar for the cards picked in the Card Library: the one for pages picked
// anywhere (features/pick/PagesBar.tsx), with the tags' own colours.

import "../pages/editor/styles/tokens.css";

import { useMemo } from "react";

import type { ListKeys } from "../../ui/useListKeys";
import { PagesBar } from "../pick/PagesBar";
import type { PageActions } from "../pick/use-page-actions";
import type { Row } from "./filters";

export interface BulkBarProps {
  keys: ListKeys;
  /** Opens the bar's panels from the cards' keys and menu. */
  asked: PageActions;
  /** The picked cards, in the order shown. */
  rows: readonly Row[];
  /** How many cards match in all, for "Pick all". */
  shown: number;
  /** Tag schema colours, by lower-case tag. */
  tagColors: Record<string, string>;
  onSelectAll(): void;
  onClear(): void;
  /** After an action: the counts reload. The bar lets go of the pick where the cards went somewhere. */
  onDone(): void;
}

export function BulkBar({ keys, asked, rows, shown, tagColors, onSelectAll, onClear, onDone }: BulkBarProps) {
  const notes = useMemo(() => rows.map((row) => row.note), [rows]);
  return <PagesBar keys={keys} asked={asked} rows={notes} total={shown} noun="card" tagColors={tagColors} onPickAll={onSelectAll} onClear={onClear} onDone={onDone} />;
}
