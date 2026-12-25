// "Needs a look": the projects that ask for something, one line each with the
// reason and the one thing that settles it. Not there when nothing does. A
// line that is settled stays where it is until the hand has left.

import "../hub-rows.css";

import { useCallback, useMemo } from "react";

import { IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Row, useRowState } from "../../../../ui/Row";
import { RowList } from "../../../../ui/RowList";
import { useListKeys } from "../../../../ui/useListKeys";
import { iconOf } from "../../../workspace/names";
import { howFrom, useWorkspace } from "../../../workspace/store";
import type { TaskKeys } from "../../tasks/model";
import { archiveProject, pageOf } from "../hub-actions";
import { NEEDS_SHOWN, needing, type ProjectItem } from "./item";
import { askToPause } from "./pause";
import { crossTo, useEntered, wayOut } from "./sections";
import { StepCell, StepLine } from "./Step";
import { tickStep } from "./step-actions";
import { useHeldOrder } from "./use-held-order";
import type { HubActions } from "./way-props";

interface Props {
  /** Every project, those that need nothing too. */
  items: readonly ProjectItem[];
  today: string;
  keys: TaskKeys;
  folded: boolean;
  onFold(folded: boolean): void;
  /** Lists all that need a look; null where that is what the list shows. */
  onAll: (() => void) | null;
  typing: string | null;
  onType(folder: string | null): void;
  actions: HubActions;
}

export function NeedsLook({ items, today, keys, folded, onFold, onAll, typing, onType, actions }: Props) {
  const all = useMemo(() => needing(items), [items]);
  const byFolder = useMemo(() => new Map(items.map((i) => [i.folder, i])), [items]);
  const first = useMemo(() => [{ id: "need", items: all.slice(0, NEEDS_SHOWN).map((i) => i.folder) }].filter((g) => g.items.length > 0), [all]);
  const there = useCallback((folder: string) => byFolder.has(folder), [byFolder]);
  const held = useHeldOrder(first, "need", there);
  // What came meanwhile waits too: the lines are not more than five.
  const rows = useMemo(() => [...(held.groups[0]?.items ?? [])].slice(0, NEEDS_SHOWN), [held.groups]);
  const list = useListKeys({
    rows,
    onOpen: (folder, event) => actions.open(folder, howFrom(event)),
    onPeek: (folder) => actions.peek(folder),
    onMenu: (folder, at) => actions.menu(folder, at, null),
    actions: {
      status: ([folder]) => folder && actions.edit(folder, "status"),
      date: ([folder]) => folder && actions.edit(folder, "day"),
      tag: ([folder]) => {
        const next = folder === undefined ? null : byFolder.get(folder)?.next;
        if (next) void tickStep(next, keys);
      },
    },
    textOf: (folder) => byFolder.get(folder)?.title ?? "",
  });
  useEntered(list);
  if (rows.length === 0) return null;
  return (
    <section
      className="kasten-hub-section"
      aria-label="Needs a look"
      data-section="needs"
      {...held.box}
      onKeyDown={(event) => {
        const by = event.defaultPrevented ? null : wayOut(list, event.key);
        const root = event.currentTarget.closest<HTMLElement>(".kasten-hub");
        if (by !== null && event.target === list.el && root && crossTo(root, event.currentTarget, by)) event.preventDefault();
      }}
    >
      <h2 className="kasten-hub-head">
        <button type="button" aria-expanded={!folded} onClick={() => onFold(!folded)}>
          Needs a look <span>{all.length}</span>
          <Icon name="chevron" className="size-3.5" />
        </button>
        {onAll && all.length > NEEDS_SHOWN && (
          <button type="button" className="kasten-hub-head-act" onClick={onAll}>
            Show all
          </button>
        )}
      </h2>
      {!folded && (
        <RowList label="Projects that need a look" keys={list}>
          {rows.map((folder) => {
            const item = byFolder.get(folder);
            return item && <NeedRow key={folder} item={item} today={today} keys={keys} typing={typing === folder} onType={onType} actions={actions} />;
          })}
        </RowList>
      )}
    </section>
  );
}

interface RowProps extends Pick<Props, "today" | "keys" | "onType" | "actions"> {
  item: ProjectItem;
  typing: boolean;
}

function NeedRow({ item, today, keys, typing, onType, actions }: RowProps) {
  const { need, folder, title } = item;
  return (
    <Row
      id={folder}
      title={title}
      className="kasten-prow is-need"
      mark={<IconOrEmoji icon={iconOf({ icon: item.s.icon, kind: "project" })} />}
      actions={
        <IconButton
          icon="more"
          size="sm"
          label={`More for ${title}`}
          title="More"
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            actions.menu(folder, { x: box.left, y: box.bottom + 4 }, event.currentTarget);
          }}
        />
      }
    >
      <span className="kasten-need-cells">
        <span className="kasten-prow-title">{title}</span>
        <span className="kasten-need-why" data-over={need?.kind === "overdue" || need?.kind === "late-steps" || undefined}>
          {need ? need.text : "Settled"}
        </span>
        <span className="kasten-prow-cell is-step">
          <Settle item={item} today={today} keys={keys} typing={typing} onType={onType} actions={actions} />
        </span>
      </span>
    </Row>
  );
}

function Settle({ item, today, keys, typing, onType, actions }: RowProps) {
  const tab = useRowState(item.folder).current ? 0 : -1;
  const settle = item.need?.settle;
  if (typing || settle === "add-step") return <StepCell item={item} today={today} keys={keys} typing={typing} onType={onType} />;
  const page = pageOf(item.s);
  const { title } = item;
  // What settles it, each with the name a screen reader says.
  const ways: { label: string; name: string; tip?: string; run(): void }[] =
    settle === "move-day"
      ? [{ label: "Move the day", name: `Move the deadline of “${title}”`, tip: "Move the deadline (D)", run: () => actions.edit(item.folder, "day") }]
      : settle === "review"
        ? [{ label: "Review", name: `Review what is proposed in “${title}”`, run: () => useWorkspace.getState().go({ view: "review" }) }]
        : settle === "pause"
          ? [
              { label: "Next step", name: `Add a next step to “${title}”`, tip: "Add a to-do (A)", run: () => onType(item.folder) },
              { label: "Pause…", name: `Pause “${title}”`, run: () => askToPause(page) },
              { label: "Archive", name: `Archive “${title}”`, run: () => void archiveProject(item.s, true) },
            ]
          : [];
  if (ways.length > 0)
    return (
      <span className="kasten-need-ways">
        {ways.map((w) => (
          <button key={w.label} type="button" tabIndex={tab} aria-label={w.name} title={w.tip} className="kasten-prow-add is-plain" onClick={w.run}>
            {w.label}
          </button>
        ))}
      </span>
    );
  return item.next && <StepLine step={item.next} guessed={item.guessed} today={today} keys={keys} tab={tab} />;
}
