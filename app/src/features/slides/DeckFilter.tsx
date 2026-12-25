import { useRef } from "react";

import { Menu, type MenuEntry } from "../../shell/Menu";
import { Chip } from "../../ui/Chip";
import { Icon } from "../../ui/Icon";
import { type DeckFilters, type FilterChoices, filterWords } from "./deck-filter";
import type { DeckFind } from "./use-deck-find";

/** The menu of filters: a list for each kind, of which one is chosen. A kind with nothing to choose between is not there. */
function filterMenu(filters: DeckFilters, choices: FilterChoices, reading: boolean, onFilters: (next: DeckFilters) => void): MenuEntry[] {
  const { projects, designs, years, given } = choices;
  const kind = <K extends keyof DeckFilters>(key: K, label: string, any: string, options: readonly { value: DeckFilters[K]; label: string }[], waiting = false): MenuEntry => ({
    label,
    submenu: [
      { label: any, id: "any", checked: filters[key] === null, onSelect: () => onFilters({ ...filters, [key]: null }) },
      ...options.map((option) => ({ label: option.label, id: `is ${String(option.value)}`, title: option.label, checked: filters[key] === option.value, onSelect: () => onFilters({ ...filters, [key]: option.value }) })),
      ...(waiting ? [{ heading: "Reading the decks…" }] : []),
    ],
  });
  return [
    ...(projects.length > 0 ? [kind("project", "Project", "Any project", [...projects.map(({ key, title }) => ({ value: key, label: title })), { value: "", label: "Not in a project" }])] : []),
    ...(designs.length > 1 || reading || filters.design !== null ? [kind("design", "Design", "Any design", designs.map((name) => ({ value: name, label: name })), reading)] : []),
    ...(years.length > 1 || filters.year !== null ? [kind("year", "Last edited", "Any year", years.map((year) => ({ value: year, label: String(year) })))] : []),
    ...(given
      ? [
          kind("given", "Talk", "Given or not", [
            { value: true, label: "Given" },
            { value: false, label: "Not given yet" },
          ]),
        ]
      : []),
  ];
}

/** The filters behind one button, each chosen one beside it as a small word that can be taken away, and while anything is looked for how many decks that leaves, with the way back to all. */
export function DeckFilter({ find }: { find: DeckFind }) {
  const box = useRef<HTMLDivElement>(null);
  const { filters, setFilters, choices, reading, on, found, total } = find;
  const items = filterMenu(filters, choices, reading, setFilters);
  // What is pressed here goes away with the press; the keyboard stays with the filters.
  const back = () => box.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
  return (
    // The designs are read as somebody comes near the button, so that the menu has them as it opens.
    <div ref={box} className="flex min-w-0 flex-wrap items-center gap-2" onPointerEnter={find.wantDesigns} onFocus={find.wantDesigns}>
      {items.length > 0 && (
        <Menu label="Filter the decks" align="left" items={items} buttonClass="ui-btn">
          <Icon name="filter" className="size-4" />
          Filter
        </Menu>
      )}
      {filterWords(filters, choices).map(({ key, words }) => (
        <Chip
          key={key}
          label={words}
          onRemove={() => {
            setFilters({ ...filters, [key]: null });
            back();
          }}
        >
          <span className="max-w-40 truncate" title={words}>
            {words}
          </span>
        </Chip>
      ))}
      {on && (
        <span className="text-12 text-muted">
          <span role="status">
            {found.length.toLocaleString()} of {total.toLocaleString()}
          </span>
          {", "}
          <button
            type="button"
            className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-current"
            onClick={() => {
              find.showAll();
              back();
            }}
          >
            show all
          </button>
        </span>
      )}
    </div>
  );
}
