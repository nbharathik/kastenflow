// "Properties": what a view shows of its pages. A switch for each property,
// the ones shown in their order, dragged or moved with Alt and an arrow key.
// A new property is made here too; types, options and names are in "Edit
// properties". Every choice is saved with the view.

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import type { PropDef, TagSchema, TagView } from "../../../lib/vault/types";
import { say } from "../../../lib/say";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import { Dropdown } from "../../library/Dropdown";
import { validKey } from "../../panel/properties/values";
import { altMove } from "../sort-order";
import { offered, shownDefs, withShown, withShownOrder, type ShownDef } from "../views/shown";
import { Glyph } from "../views/table/icons";
import { addProperty } from "../views/table/option-edit";
import { Panel } from "./Panel";
import { PROPERTY_TYPES } from "./property-types";
import { useReorder } from "./use-reorder";

/** More properties than this are found by typing. */
const MANY = 8;

interface Props {
  anchor: RefObject<HTMLElement | null>;
  view: TagView;
  schema: TagSchema | null;
  onChange(next: TagView): void;
  /** Saves the properties the pages have; without it none can be made here. */
  onSaveProperties?(properties: PropDef[]): Promise<boolean>;
  /** Opens the editor of all properties. */
  onEdit?(): void;
  onClose(): void;
}

/** Whether a view of this kind shows properties beside a page's title. */
export const showsProperties = (view: TagView): boolean => view.type !== "calendar" && view.type !== "timeline" && view.type !== "chart";

export function PropertiesPanel({ anchor, view, schema, onChange, onSaveProperties, onEdit, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState(false);
  const all = useMemo(() => offered(view, schema), [view, schema]);
  const shown = useMemo(() => shownDefs(view, schema), [view, schema]);
  const on = new Set(shown.map((d) => d.key));
  const q = query.trim().toLowerCase();
  const wanted = (def: ShownDef) => !q || def.label.toLowerCase().includes(q);
  const above = shown.filter(wanted);
  const below = all.filter((def) => !on.has(def.key) && wanted(def));

  const place = (from: number, to: number) => {
    const rest = shown.filter((_, i) => i !== from);
    onChange(withShownOrder(view, schema, shown[from]!.key, rest[to]?.key ?? null));
    say(`${shown[from]!.label}, ${to + 1} of ${shown.length}`, { about: "property order" });
  };
  const { list, onPointerDown } = useReorder<HTMLDivElement>("y", place);

  // A row that changes its place keeps the keyboard.
  const follow = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (follow.current === null) return;
    list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(follow.current)}"]`)?.focus();
    follow.current = null;
  }, [view, list]);

  const toggle = (key: string) => {
    follow.current = key;
    onChange(withShown(view, schema, key, !on.has(key)));
  };
  const onRowKey = (event: KeyboardEvent, key: string) => {
    const from = shown.findIndex((d) => d.key === key);
    const to = event.altKey && from >= 0 && !q ? altMove(event.key, from) : null;
    if (to === null || to < 0 || to >= shown.length) return;
    event.preventDefault();
    follow.current = key;
    place(from, to);
  };
  /** ↑ and ↓ go through the panel's fields and buttons. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.altKey || (event.key !== "ArrowDown" && event.key !== "ArrowUp") || (event.target as Element).closest('[role="listbox"]')) return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button")];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    stops[(at + (event.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length]?.focus();
  };

  const row = (def: ShownDef, movable: boolean) => (
    <div key={def.key} className="kasten-bar-prop" data-reorder={movable ? "" : undefined}>
      <button
        type="button"
        role="switch"
        aria-checked={on.has(def.key)}
        aria-label={def.label}
        aria-description={movable ? "Alt with an arrow key moves it" : undefined}
        data-key={def.key}
        onClick={() => toggle(def.key)}
        onKeyDown={(event) => onRowKey(event, def.key)}
      >
        <span className="kasten-bar-prop-grip" aria-hidden="true">
          {movable && <Icon name="grip" className="size-3.5" />}
        </span>
        <Glyph name={def.def?.type ?? def.key} />
        <span className="truncate">{def.label}</span>
        <Icon name={on.has(def.key) ? "eye" : "eye-off"} className="kasten-bar-prop-eye size-4" />
      </button>
    </div>
  );
  const heading = (text: string, all: string, columns: string[]) => (
    <div className="kasten-bar-props-head">
      <span>{text}</span>
      {!q && (
        <button type="button" className="kasten-bar-quiet" onClick={() => onChange({ ...view, columns })}>
          {all}
        </button>
      )}
    </div>
  );

  return (
    <Panel label="Properties" anchor={anchor} align="right" onClose={onClose} className="is-props">
      <div className="contents" onKeyDown={onKeyDown}>
        {making && onSaveProperties ? (
          <NewProperty
            schema={schema}
            onSave={onSaveProperties}
            onBack={() => setMaking(false)}
            onMade={(key, defs) => {
              setMaking(false);
              const next = withShown(view, { ...(schema ?? { name: "", color: null, views: [], path: "" }), properties: defs }, key, true);
              if (next !== view && showsProperties(view)) onChange(next);
            }}
          />
        ) : (
          <>
            {showsProperties(view) && (
              <>
                {all.length > MANY && <SearchField value={query} onChange={setQuery} placeholder="Find a property" />}
                <div ref={list} className="kasten-bar-props" onPointerDown={q ? undefined : onPointerDown}>
                  {above.length > 0 && heading("Shown in this view", "Hide all", [])}
                  {above.map((def) => row(def, !q && shown.length > 1))}
                  {below.length > 0 && heading("Hidden", "Show all", [...shown, ...below].map((d) => d.key))}
                  {below.map((def) => row(def, false))}
                  {above.length + below.length === 0 && <p className="kasten-bar-note">{q ? "No property matches" : "No properties yet"}</p>}
                </div>
              </>
            )}
            {(onSaveProperties || onEdit) && (
              <div className="kasten-bar-props-foot">
                {onSaveProperties && (
                  <button type="button" onClick={() => setMaking(true)}>
                    <Icon name="plus" className="size-4" /> New property
                  </button>
                )}
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit();
                    }}
                  >
                    <Icon name="sliders" className="size-4" /> Edit properties…
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

interface NewPropertyProps {
  schema: TagSchema | null;
  onSave(properties: PropDef[]): Promise<boolean>;
  onBack(): void;
  onMade(key: string, properties: PropDef[]): void;
}

function NewProperty({ schema, onSave, onBack, onMade }: NewPropertyProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState("text");
  const [busy, setBusy] = useState(false);
  const planned = addProperty(schema?.properties ?? [], name, type);
  const key = name.trim();
  const why = !key || planned ? null : validKey(key) ? "There is a property of that name already" : "A name has letters, digits, - and _, and starts with a letter";
  const submit = async () => {
    if (!planned || busy) return;
    setBusy(true);
    const saved = await onSave(planned.defs);
    setBusy(false);
    if (saved) onMade(planned.key, planned.defs);
  };
  return (
    <form
      className="kasten-bar-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="kasten-bar-props-head">
        <span>New property</span>
        <button type="button" className="kasten-bar-quiet" onClick={onBack}>
          Back
        </button>
      </div>
      <input autoFocus className="kasten-bar-input" aria-label="Property name" aria-invalid={why !== null} placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
      <Dropdown label="Property type" value={type} filterable={false} options={PROPERTY_TYPES.filter((t) => t.type !== "formula").map((t) => ({ value: t.type, label: t.label }))} onChange={setType} />
      {why && (
        <p className="kasten-bar-note" role="status">
          {why}
        </p>
      )}
      <Button type="submit" tone="primary" disabled={!planned || busy}>
        Add property
      </Button>
    </form>
  );
}
