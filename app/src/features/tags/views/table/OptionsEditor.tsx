// The options of a select or multi-select column: rename, put in order, take
// off. A new name follows into every note that has the option; one taken off
// stays in the notes that have it. Each can be taken back. An option's colour
// comes from its place in the list, so putting it elsewhere gives it another.

import { useContext, useRef, type RefObject } from "react";

import { useFlip } from "../../../../lib/flip";
import type { PropDef, TagSchema } from "../../../../lib/vault/types";
import { chipStyle, optionSwatch } from "../../../panel/properties/schemas";
import type { Column } from "./columns";
import { Floating } from "./Floating";
import { Glyph } from "./icons";
import { moveOption, removeOption, renameOption } from "./option-edit";
import { SchemaToolsContext } from "./schema-tools";

interface OptionsEditorProps {
  anchor: RefObject<HTMLElement | null>;
  column: Column;
  schema: TagSchema;
  /** `refocus` gives keys back to the header's button. */
  onClose(refocus: boolean): void;
}

export function OptionsEditor({ anchor, column, schema, onClose }: OptionsEditorProps) {
  const panel = useRef<HTMLDivElement>(null);
  const options = schema.properties.find((p) => p.key === column.key)?.options ?? [];
  const rows = useRef<HTMLUListElement>(null);
  useFlip(rows, options.join("\n"));
  const { change } = useContext(SchemaToolsContext);
  const run = (properties: PropDef[] | null, renamed?: { from: string; to: string }) => {
    if (!properties) return;
    // Where an option stands is seen at once and needs no notice; Ctrl+Z puts it back.
    const moved = !renamed && properties.every((p, i) => p.options.length === schema.properties[i]?.options.length);
    void change(schema, { properties, options: renamed ? [{ key: column.key, ...renamed }] : [] }, moved);
  };
  return (
    <Floating anchor={anchor} label={`Options of ${column.label}`} onClose={() => onClose(false)} minWidth={280}>
      <div
        ref={panel}
        className="kasten-table-options-edit"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onClose(true);
        }}
      >
        <div className="kasten-table-menu-label">Options of {column.label}</div>
        {options.length === 0 ? (
          <p className="kasten-table-pop-empty">No options yet. Type a new value in a cell to create one.</p>
        ) : (
          <ul ref={rows} aria-label="Options" className="kasten-table-option-rows">
            {options.map((option, i) => (
              <li key={`${option}:${options.indexOf(option) === i ? "" : i}`} data-flip={option}>
                <span className="kasten-table-chip kasten-table-option-dot" style={chipStyle(optionSwatch(option, options))} aria-hidden="true" />
                <input
                  autoFocus={i === 0}
                  className="kasten-table-pop-search"
                  aria-label={`Name of option ${option}`}
                  defaultValue={option}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") (e.target as HTMLInputElement).value = option;
                  }}
                  onBlur={(e) => {
                    const next = renameOption(schema.properties, column.key, option, e.target.value);
                    if (next) run(next, { from: option, to: e.target.value.trim() });
                    else e.target.value = option;
                  }}
                />
                <button type="button" className="kasten-table-pop-x" aria-label={`Move ${option} up`} disabled={i === 0} onClick={() => run(moveOption(schema.properties, column.key, option, -1))}>
                  <Glyph name="up" />
                </button>
                <button type="button" className="kasten-table-pop-x" aria-label={`Move ${option} down`} disabled={i === options.length - 1} onClick={() => run(moveOption(schema.properties, column.key, option, 1))}>
                  <Glyph name="down" />
                </button>
                <button type="button" className="kasten-table-pop-x" aria-label={`Remove ${option}`} onClick={() => run(removeOption(schema.properties, column.key, option))}>
                  <Glyph name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="kasten-table-pop-note kasten-table-options-hint">A new name follows into every note that has the option. Taking one off leaves it in those notes. The colour follows the place in the list.</p>
      </div>
    </Floating>
  );
}
