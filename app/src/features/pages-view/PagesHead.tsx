// What stands at the left of the bar over a view in a page: one control that
// changes the kind of view, and the view's name as a quiet heading. The name is
// edited where it stands (a click, or F2 on the kind).

import { useRef, useState } from "react";

import { Menu, type MenuEntry } from "../../shell/Menu";
import { Icon } from "../../ui/Icon";
import { KIND_NAMES } from "../tags/model";
import { KIND_ICONS } from "../tags/ViewTabs";
import { PAGES_KINDS, type PagesKind } from "./form";

interface Props {
  kind: PagesKind;
  /** "" for a view without one. */
  name: string;
  onKind(kind: PagesKind): void;
  onName(name: string): void;
  onAddPages(): void;
}

const small = (kind: PagesKind) => <Icon name={KIND_ICONS[kind]} className="size-4" />;

export function PagesHead({ kind, name, onKind, onName, onAddPages }: Props) {
  const [naming, setNaming] = useState(false);
  const items: MenuEntry[] = [
    ...PAGES_KINDS.map((k): MenuEntry => ({ label: KIND_NAMES[k], icon: small(k), hint: k === kind ? "now" : undefined, disabled: k === kind, onSelect: () => onKind(k) })),
    "divider",
    { label: name ? "Rename" : "Add a name", icon: <Icon name="edit" className="size-4" />, hint: "F2", onSelect: () => setNaming(true) },
    { label: "Add pages…", icon: <Icon name="list-plus" className="size-4" />, onSelect: onAddPages },
  ];
  return (
    <div
      className="kasten-pages-head"
      onKeyDown={(event) => {
        if (event.key !== "F2" || naming) return;
        event.preventDefault();
        setNaming(true);
      }}
    >
      <Menu label={`Show as ${KIND_NAMES[kind].toLowerCase()}`} align="left" buttonClass="kasten-pages-kind kasten-bar-tool" items={items}>
        {small(kind)}
        {!name && !naming && <span>{KIND_NAMES[kind]}</span>}
        <Icon name="chevron-down" className="size-3" />
      </Menu>
      {naming ? (
        <NameField
          name={name}
          onDone={(next) => {
            setNaming(false);
            if (next !== null && next !== name) onName(next);
          }}
        />
      ) : (
        name && (
          <button type="button" className="kasten-pages-name kasten-bar-tool" title="Rename (F2)" onClick={() => setNaming(true)}>
            {name}
          </button>
        )
      )}
    </div>
  );
}

function NameField({ name, onDone }: { name: string; onDone(name: string | null): void }) {
  const [value, setValue] = useState(name);
  const done = useRef(false);
  const finish = (next: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(next);
  };
  return (
    <input
      autoFocus
      aria-label="Name of this view"
      placeholder="Name"
      className="kasten-pages-name-field"
      value={value}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value.trim())}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        event.stopPropagation();
        if (event.key === "Enter") finish(value.trim());
        if (event.key === "Escape") finish(null);
      }}
    />
  );
}
