// A view's pages as a list: one quiet line each, with its icon and title, and
// the properties the view shows in grey at the right. The line opens the page;
// "New" is the last one. Grouped, the pages stand under headers that stick.

import "./list/list.css";

import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { readableDate } from "../../../lib/dates";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { usePrefs } from "../../workspace/prefs";
import { ALL } from "./list/groups";
import { GroupMark } from "./list/GroupMark";
import { NewLine } from "./list/NewLine";
import { NoPages, PageFoot } from "./list/PageFoot";
import { PageRow } from "./list/PageRow";
import { usePageList } from "./list/use-page-list";
import type { ViewProps } from "./types";
import { hasValue, ValueText } from "./value-text";

/** The rows' height in each density (`--row-list`). */
const ROW = { comfortable: 34, compact: 28 } as const;

export function ListView(props: ViewProps) {
  // Another view is another list: its own current row, picks and half-typed words.
  return <Pages key={`${props.tag} ${props.view.name}`} {...props} />;
}

function Pages(props: ViewProps) {
  const list = usePageList(props);
  const { keys, byPath, defs, groups, typing, api } = list;
  const height = ROW[usePrefs((s) => s.contentDensity)];
  const row = (path: string) => <PageRow note={byPath.get(path)!} defs={defs} api={api} />;
  const lines = (ids: readonly string[]) => (
    <RowWindow ids={ids} height={height}>
      {row}
    </RowWindow>
  );
  return (
    <div ref={list.root} className="kasten-pages">
      {list.empty ? (
        <NoPages list={list} props={props} />
      ) : (
        <RowList label={list.label} keys={keys} still={typing.at !== null} {...list.handlers}>
          {groups
            ? groups.map((group) => (
                <RowGroup key={group.head} id={group.head} name={group.label} mark={<GroupMark group={group} spec={list.spec!} schema={props.schema} />} onNew={list.canMakeIn ? list.newIn : undefined} newLabel="New page">
                  {lines(group.paths)}
                  {list.canMakeIn && <NewLine glides head={group.head} group={group.label} typing={typing} keys={keys} onOpen={list.newIn} />}
                </RowGroup>
              ))
            : lines(list.paths)}
          {list.plain && <NewLine glides head={ALL} typing={typing} keys={keys} onOpen={list.newIn} />}
        </RowList>
      )}
      <PageFoot list={list} props={props} noun="page" />
      {list.menu}
    </div>
  );
}

/** A value as a short label: lists joined, dates in words, ticks as ✓. */
export function shortValue(value: unknown, def: PropDef | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(", ");
  if (def?.type === "checkbox") return value === true || value === "true" ? "✓" : "";
  return def?.type === "date" ? readableDate(value) : String(value);
}

/** A page's values as quiet text, one after another. */
export function Values({ note, defs }: { note: NoteMeta; defs: PropDef[] }) {
  return (
    <span className="kasten-values">
      {defs
        .map((def) => ({ key: def.key, label: def.key, def }))
        .filter((def) => hasValue(note, def))
        .map((def) => (
          <ValueText key={def.key} note={note} def={def} />
        ))}
    </span>
  );
}
