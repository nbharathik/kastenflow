// The second step of the "+" menu: the name of the new property, whose type
// was chosen in the first. It goes into the schema (or to the source that
// keeps its own properties), then shows as a column of this view.

import { useState, type RefObject } from "react";

import type { PropDef, TagSchema, TagView } from "../../../../lib/vault/types";
import { validKey } from "../../../panel/properties/values";
import { showColumn } from "./columns";
import { Floating } from "./Floating";
import { Glyph } from "./icons";
import { addProperty } from "./option-edit";

/** The types a new property can have, as the Properties panel offers them. */
export const TYPES: readonly [string, string][] = [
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
  schema: TagSchema | null;
  type: string;
  save(defs: readonly PropDef[]): Promise<boolean>;
  change(next: TagView): void;
  onClose(refocus: boolean): void;
}

const NONE: PropDef[] = [];

export function NewProperty({ anchor, view, schema, type, save, change, onClose }: NewPropertyProps) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const planned = addProperty(schema?.properties ?? NONE, name, type);
  const trimmed = name.trim();
  const why = trimmed && !planned ? (validKey(trimmed) ? "A property of that name exists, or the name is not allowed" : "A property name has letters, digits, - and _, and starts with a letter") : null;

  async function submit() {
    if (!planned || busy) return;
    setBusy(true);
    const ok = await save(planned.defs);
    setBusy(false);
    if (!ok) return;
    // A view that lists its columns shows the new one at the end.
    const next = showColumn(view, { ...(schema ?? { name: view.name, color: null, path: "", views: [] }), properties: planned.defs }, planned.key);
    if (next !== view) change(next);
    onClose(true);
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
        <div className="kasten-table-menu-head">
          <Glyph name={type} />
          <span>{TYPES.find(([value]) => value === type)?.[1] ?? type}</span>
        </div>
        <input autoFocus className="kasten-table-pop-search" aria-label="Property name" placeholder="Name, then Enter" value={name} onChange={(e) => setName(e.target.value)} />
        {why && (
          <p className="kasten-table-pop-note" role="status">
            {why}
          </p>
        )}
        <button type="submit" className="kasten-table-menu-item kasten-table-new-prop-go" disabled={!planned || busy}>
          <span>Add property</span>
        </button>
      </form>
    </Floating>
  );
}
