// The bar at the foot of a list or a gallery while pages are picked, and what
// stands there when it has none. The bar follows the picks by itself, so
// picking a row draws that row and the bar, not the list.

import { useMemo } from "react";

import { EmptyState } from "../../../../ui/States";
import { useListState } from "../../../../ui/useListKeys";
import { PagesBar } from "../../../pick/PagesBar";
import { FilteredEmpty } from "../../bar/FilteredEmpty";
import type { ViewProps } from "../types";
import { ALL } from "./groups";
import type { PageList } from "./use-page-list";

export function PageFoot({ list, props, noun }: { list: PageList; props: ViewProps; noun: "page" | "card" }) {
  const { keys, notes, asked } = list;
  const picked = useListState(keys, (s) => s.picked);
  const rows = useMemo(() => (picked.size === 0 ? [] : notes.filter((n) => picked.has(n.path))), [notes, picked]);
  return (
    <PagesBar keys={keys} rows={rows} total={notes.length} onPickAll={keys.pickAll} onClear={keys.clear} properties={props.schema?.properties} noun={noun} asked={asked} takeOut={props.takeOut} />
  );
}

/** One line and one button: to the first page, or to all that a filter hides. */
export function NoPages({ list, props }: { list: PageList; props: ViewProps }) {
  const { view, onChange } = props;
  if ((view.filter?.length ?? 0) > 0) return <FilteredEmpty onClear={() => onChange({ ...view, filter: [] })} />;
  return <EmptyState title="No pages here yet" action={{ label: "New page", run: () => list.newIn(ALL) }} />;
}
