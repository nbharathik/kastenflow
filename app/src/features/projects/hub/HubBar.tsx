// The line at the top of the page of all projects: the filter to type in,
// what is shown, and how it is arranged. Each narrowing says how many it
// leaves, by the same rule as the list itself.

import { forwardRef, type KeyboardEvent } from "react";

import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Kbd } from "../../../ui/Kbd";
import { SORTS, STALE_DAYS, STATUS_FILTERS, type Focus, type StatusFilter } from "./hub-model";
import { COLUMNS, type HubPrefs, type WayPrefs } from "./hub-prefs";

const FOCUSES: readonly { id: Focus; label: string }[] = [
  { id: "need", label: "Needs a look" },
  { id: "overdue", label: "Overdue to-dos" },
  { id: "review", label: "Review due" },
  { id: "stale", label: `Quiet for ${STALE_DAYS} days` },
];
const GROUPS = [
  { id: "status", label: "Status" },
  { id: "tag", label: "Tag" },
  { id: "none", label: "No groups" },
] as const;

interface Props {
  prefs: HubPrefs;
  onPrefs(patch: Partial<HubPrefs>): void;
  onWay(patch: Partial<WayPrefs>): void;
  counts: Record<StatusFilter, number>;
  focusCounts: Record<Focus, number>;
  archived: boolean;
  archivedCount: number;
  onArchived(on: boolean): void;
  focus: Focus | null;
  onFocus(focus: Focus | null): void;
  text: string;
  onText(text: string): void;
  /** Arrow Down in the filter goes to the projects. */
  onDown(): void;
  /** Goes through the active projects one by one; null when there is none. */
  onThrough: (() => void) | null;
}

export const HubBar = forwardRef<HTMLInputElement, Props>(function HubBar(props, field) {
  const { prefs, onPrefs, onWay, counts, focusCounts, archived, archivedCount, onArchived, focus, onFocus, text, onText, onDown, onThrough } = props;
  const mine = prefs.ways[prefs.way];
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      onDown();
    } else if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      // The first Escape empties the field; the next one gives the keys back to the list.
      event.preventDefault();
      event.stopPropagation();
      if (text) onText("");
      else onDown();
    }
  };
  const show = (status: StatusFilter, next: Focus | null, away: boolean) => () => {
    onPrefs({ status });
    onFocus(next);
    onArchived(away);
  };
  const what = archived ? "Archived" : focus ? FOCUSES.find((f) => f.id === focus)!.label : prefs.status === "all" ? "All projects" : STATUS_FILTERS.find((f) => f.id === prefs.status)!.label;
  const plain = !archived && focus === null;
  const filters: MenuEntry[] = [
    ...STATUS_FILTERS.map((f) => ({ label: f.id === "all" ? "All projects" : f.label, hint: String(counts[f.id]), checked: plain && prefs.status === f.id, onSelect: show(f.id, null, false) })),
    "divider",
    // What counts nothing is not there, unless it is what is shown now.
    ...FOCUSES.filter((f) => focusCounts[f.id] > 0 || focus === f.id).map((f) => ({ label: f.label, hint: String(focusCounts[f.id]), checked: !archived && focus === f.id, onSelect: show("all", f.id, false) })),
    "divider",
    { label: "Archived", hint: String(archivedCount), checked: archived, onSelect: show("all", null, true) },
  ];
  const view: MenuEntry[] = [
    ...(prefs.way === "board" ? [] : [{ heading: "Group by" }, ...GROUPS.map((g) => ({ label: g.label, id: `group ${g.id}`, checked: mine.group === g.id, onSelect: () => onWay({ group: g.id }) }))]),
    { heading: "Sort by" },
    ...SORTS.map((s) => ({ label: s.label, id: `sort ${s.id}`, checked: mine.sort === s.id, onSelect: () => onWay({ sort: s.id }) })),
    ...(prefs.way === "list"
      ? [
          { heading: "Columns" },
          ...COLUMNS.map((c) => {
            const on = prefs.columns.includes(c.id);
            return { label: c.label, id: `column ${c.id}`, checked: on, onSelect: () => onPrefs({ columns: on ? prefs.columns.filter((id) => id !== c.id) : COLUMNS.map((x) => x.id).filter((id) => id === c.id || prefs.columns.includes(id)) }) };
          }),
        ]
      : []),
  ];
  return (
    <div className="kasten-hub-tools">
      <label className="kasten-hub-find" data-find="">
        <Icon name="search" className="size-[15px] shrink-0 text-faint" />
        <input ref={field} type="text" value={text} placeholder="Find a project" aria-label="Find a project" aria-keyshortcuts="/" spellCheck={false} autoComplete="off" onChange={(event) => onText(event.target.value)} onKeyDown={keys} />
        {text ? (
          <button type="button" className="kasten-hub-find-clear" aria-label="Clear the filter" onClick={() => onText("")}>
            <Icon name="close" className="size-3.5" />
          </button>
        ) : (
          <Kbd keys="/" />
        )}
      </label>
      <Menu label={`Show: ${what}`} align="left" items={filters} buttonClass="kasten-hub-pick">
        {what}
        <Icon name="chevron-down" className="size-3 text-faint" />
      </Menu>
      <span className="flex-1" />
      {onThrough && <Button onClick={onThrough}>Go through them</Button>}
      <Menu label="Customize" items={view} buttonClass="kasten-hub-pick">
        Customize
        <Icon name="chevron-down" className="size-3 text-faint" />
      </Menu>
    </div>
  );
});
