// The changes of a plan in groups by kind, each with its tick and its reason.
// The list's picked rows are the ticks, so X, Shift with the arrows and Ctrl+A
// tick as they pick in any list; Space opens a look at the pages of a change.

import { memo, useMemo } from "react";

import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import type { ListKeys } from "../../ui/useListKeys";
import { lacks, type PlanGroup, type PlanView, REFUSED, wordsOf } from "./model";

/** A change's two lines, in pixels (`--row-h` in organise.css). */
const ROW = 48;

const ChangeRow = memo(function ChangeRow({ id, title, why, refused }: { id: string; title: string; why: string; refused: boolean }) {
  return <Row id={id} title={title} detail={why} className={refused ? "is-refused" : ""} />;
});

/** The tick of a whole group: on, off, or some of it. */
function GroupTick({ group, on, onTick }: { group: PlanGroup; on: ReadonlySet<string>; onTick(ids: readonly string[], on: boolean): void }) {
  const many = group.items.filter((id) => on.has(id)).length;
  const state = many === 0 ? false : many === group.items.length ? true : "mixed";
  return (
    <button type="button" role="checkbox" aria-checked={state} aria-label={`All of ${group.name}`} className="or-group-tick" onClick={() => onTick(group.items, state !== true)}>
      <span className="ui-row-check" aria-checked={state}>
        <Icon name={state === "mixed" ? "minus" : "check"} className="size-3" strokeWidth={3} />
      </span>
    </button>
  );
}

interface ChangeListProps {
  view: PlanView;
  groups: readonly PlanGroup[];
  folded: ReadonlySet<string>;
  on: ReadonlySet<string>;
  keys: ListKeys;
  onTick(ids: readonly string[], on: boolean): void;
}

export function ChangeList({ view, groups, folded, on, keys, onTick }: ChangeListProps) {
  const names = useMemo(() => new Map(view.checked.plan.changes.map((change) => [change.id, wordsOf(change, view, view.refused.has(change.id))])), [view]);
  const row = (id: string) => {
    const refused = view.refused.get(id);
    const why = refused ?? (on.has(id) ? null : lacks(view, id, on)) ?? view.byId.get(id)!.why;
    return <ChangeRow id={id} title={names.get(id)!} why={why} refused={refused !== undefined} />;
  };
  return (
    <RowList label="Changes" keys={keys} still className="or-list">
      {groups.map((group) => (
        <RowGroup key={group.id} id={group.id} name={group.name} actions={group.id === REFUSED ? undefined : <GroupTick group={group} on={on} onTick={onTick} />}>
          {!folded.has(group.id) && (
            <RowWindow ids={group.items} height={ROW}>
              {row}
            </RowWindow>
          )}
        </RowGroup>
      ))}
    </RowList>
  );
}
