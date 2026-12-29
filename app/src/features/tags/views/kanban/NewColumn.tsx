// The last thing on a board: "New column", which turns into a field. A column
// is an option of the select the board groups by, so Enter adds the option, and
// the field stays for the next one; Esc closes it.

import { useLayoutEffect, useRef, useState } from "react";

import type { PropDef, TagSchema } from "../../../../lib/vault/types";
import { Icon } from "../../../../ui/Icon";
import { useWorkspace } from "../../../workspace/store";
import { sameText } from "../table/format";
import type { SchemaTools } from "../table/schema-tools";
import { withColumn } from "./model";

interface Props {
  schema: TagSchema;
  def: PropDef;
  /** The values the board has a column for now. */
  values: readonly string[];
  tools: SchemaTools;
  /** The keyboard goes back to the cards. */
  onLeave(): void;
}

export function NewColumn({ schema, def, values, tools, onLeave }: Props) {
  const [text, setText] = useState<string | null>(null);
  const busy = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const open = text !== null;
  // The column just made pushed the field on: it stays in view.
  useLayoutEffect(() => {
    if (open) field.current?.parentElement?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [open, def.options.length]);
  const add = async (name: string) => {
    if (!name || busy.current) return;
    const properties = withColumn(schema.properties, def.key, values, name);
    if (!properties) return useWorkspace.getState().toast(`There is a column “${def.options.find((o) => sameText(o, name)) ?? name}” already`);
    busy.current = true;
    const saved = await tools.change(schema, { properties }, true);
    busy.current = false;
    // A name that was refused stays in the field, and so do words typed since.
    if (saved) setText((now) => (now?.trim() === name ? "" : now));
  };
  if (text === null)
    return (
      <button type="button" className="kasten-kanban-out kasten-kanban-more" onClick={() => setText("")}>
        <Icon name="plus" className="size-4" />
        New column
      </button>
    );
  return (
    <span className="kasten-kanban-name-new">
      <input
        ref={field}
        autoFocus
        className="kasten-newline-field"
        aria-label={`Name of a new column for ${def.key}`}
        placeholder="Name, then Enter"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            void add(text.trim());
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setText(null);
            onLeave();
          }
        }}
        onBlur={() => !text.trim() && document.hasFocus() && setText(null)}
      />
    </span>
  );
}
