// The left pane of Settings: a search box over the groups. Up and Down move
// between them, Enter opens one; while a search is on the list shows only the
// groups that have a match, each with how many. In a narrow window it is a
// page of its own, and only the search stays over a group.

import { type KeyboardEvent, type RefObject } from "react";

import { Icon } from "../../../../ui/Icon";
import { Kbd } from "../../../../ui/Kbd";
import { SearchField } from "../../../../ui/SearchField";
import { useUpdates } from "../../../updates/store";
import { GROUPS, type Found, type GroupId } from "./index";

interface NavProps {
  query: string;
  onQuery(query: string): void;
  /** Enter in the search box. */
  onEnter(): void;
  found: Found | null;
  current: GroupId;
  onPick(group: GroupId): void;
  /** What the search box is in. */
  search: RefObject<HTMLDivElement | null>;
  /** Whether the list of groups shows. */
  listed: boolean;
}

export function SettingsNav({ query, onQuery, onEnter, found, current, onPick, search, listed }: NavProps) {
  const news = useUpdates((s) => s.news !== undefined);
  const groups = GROUPS.filter((g) => found === null || (found.byGroup.get(g.id) ?? 0) > 0);
  // The one stop of the list for Tab: the open group, or the first shown.
  const stop = groups.find((g) => g.id === current)?.id ?? groups[0]?.id;

  const onListKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-nav]")];
    const at = items.indexOf(event.target as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    // Up from the first one is the search box again.
    if (to < 0) search.current?.querySelector("input")?.focus();
    else items[Math.min(items.length - 1, to)]?.focus();
  };

  return (
    <nav aria-label="Settings groups" className="kasten-set-nav">
      <div ref={search} className="kasten-set-search">
        <SearchField
          value={query}
          onChange={onQuery}
          placeholder="Search settings"
          input={{
            autoFocus: true,
            spellCheck: false,
            autoComplete: "off",
            onKeyDown: (event) => {
              if (event.key === "Enter" && query) {
                event.preventDefault();
                onEnter();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                event.currentTarget.closest("nav")?.querySelector<HTMLElement>("[data-nav][tabindex='0']")?.focus();
              }
            },
          }}
        />
        {!query && <Kbd keys="/" className="kasten-set-slash" />}
      </div>
      {listed && (
        <ul className="kasten-set-list" onKeyDown={onListKey}>
          {groups.map((g) => (
            <li key={g.id} className={g.apart && !found ? "is-apart" : undefined}>
              <button type="button" data-nav tabIndex={g.id === stop ? 0 : -1} className="kasten-set-item" aria-current={found === null && g.id === current ? "page" : undefined} onClick={() => onPick(g.id)}>
                <Icon name={g.icon} className="size-4" />
                <span className="kasten-set-item-title">{g.title}</span>
                {found && <span className="kasten-set-count">{found.byGroup.get(g.id)}</span>}
                {news && g.id === "about" && !found && <span role="img" aria-label="Something new" className="kasten-set-dot" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
