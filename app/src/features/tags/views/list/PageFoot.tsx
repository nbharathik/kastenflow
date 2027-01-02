// What stands under a list or a gallery: the button for more pages where it
// shows only the first ones, and the bar while pages are picked. And what
// stands there when it has none. The bar follows the picks by itself, so
// picking a row draws that row and the bar, not the list.

import { useMemo } from "react";

import { EmptyState } from "../../../../ui/States";
import { useListState } from "../../../../ui/useListKeys";
import { PagesBar } from "../../../pick/PagesBar";
import { FilteredEmpty } from "../../bar/FilteredEmpty";
import { EntriesFoot } from "../EntriesFoot";
import type { ViewProps } from "../types";
import { ALL } from "./groups";
import type { PageList } from "./use-page-list";

export function PageFoot({ list, props, noun }: { list: PageList; props: ViewProps; noun: "page" | "card" }) {
  const { keys, notes, asked } = list;
  const { view, onChange, inPage = false } = props;
  const picked = useListState(keys, (s) => s.picked);
  const rows = useMemo(() => (picked.size === 0 ? [] : notes.filter((n) => picked.has(n.path))), [notes, picked]);
  return (
    <>
      <EntriesFoot entries={list.entries} count={list.count} view={view} inPage={inPage} onChange={onChange} />
      <PagesBar keys={keys} rows={rows} total={notes.length} onPickAll={keys.pickAll} onClear={keys.clear} properties={props.schema?.properties} noun={noun} asked={asked} takeOut={props.takeOut} place={inPage ? "under" : "foot"} />
    </>
  );
}

/** One line and one button: to the first page, or to all that a filter hides. */
export function NoPages({ list, props }: { list: PageList; props: ViewProps }) {
  const { view, onChange } = props;
  if ((view.filter?.length ?? 0) > 0) return <FilteredEmpty onClear={() => onChange({ ...view, filter: [] })} />;
  return <EmptyState title="No pages here yet" action={{ label: "New page", run: () => list.newIn(ALL) }} />;
}
