// "New property" in the "+" menu: a name and a type. The property goes into
// the tag's schema through the core, then shows as a column of this view.

import { useState, type RefObject } from "react";

import type { TagSchema, TagView } from "../../../../lib/vault/types";
import { validKey } from "../../../panel/properties/values";
import { useWorkspace } from "../../../workspace/store";
import { showColumn } from "./columns";
import { Floating } from "./Floating";
import { addProperty } from "./option-edit";
import { saveDefs } from "./schema-tools";

/** The types a new property can have, as the Properties panel offers them. */
const TYPES: readonly [string, string][] = [
  ["text", "Text"],
  ["number", "Number"],
  ["select", "Select"],
  ["multi_select", "Multi-select"],
  ["date", "Date"],
  ["checkbox", "Checkbox"],
  ["url", "URL"],
];

interface NewPropertyProps {
  anchor: RefObject<HTMLElement | null>;
  view: TagView;
  schema: TagSchema;
  change(next: TagView): void;
  onClose(refocus: boolean): void;
}

export function NewProperty({ anchor, view, schema, change, onClose }: NewPropertyProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState("text");
  const [busy, setBusy] = useState(false);
  const planned = addProperty(schema.properties, name, type);
  const trimmed = name.trim();
  const why = trimmed && !planned ? (validKey(trimmed) ? "A property of that name exists, or the name is not allowed" : "A property name has letters, digits, - and _, and starts with a letter") : null;

  async function submit() {
    if (!planned || busy) return;
    setBusy(true);
    const ok = await saveDefs(schema.name, planned.defs);
    setBusy(false);
    if (!ok) return;
    // A view that lists its columns shows the new one at the end.
    change(showColumn(view, { ...schema, properties: planned.defs }, planned.key));
    onClose(true);
    useWorkspace.getState().toast(`Added the property ${planned.key}`);
  }

  return (
    <Floating anchor={anchor} label="New property" onClose={() => onClose(false)} minWidth={250}>
      <form
        className="kasten-table-new-prop"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onClose(true);
        }}
      >
        <div className="kasten-table-menu-label">New property</div>
        <input autoFocus className="kasten-table-pop-search" aria-label="Property name" placeholder="Name…" value={name} onChange={(e) => setName(e.target.value)} />
        <select className="kasten-table-pop-search" aria-label="Property type" value={type} onChange={(e) => setType(e.target.value)}>
          {TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {why && <p className="kasten-table-pop-note" role="status">{why}</p>}
        <button type="submit" className="kasten-table-menu-item kasten-table-new-prop-go" disabled={!planned || busy}>
          <span>Add property</span>
        </button>
      </form>
    </Floating>
  );
}
