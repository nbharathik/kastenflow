// Select and multi-select cells: the values as coloured chips; editing
// opens the options beside the cell. When the schema lists options, typed
// text that is none of them can be made one: the option goes into the
// schema first, then the value into the note.

import { useContext } from "react";

import { asList, asText } from "../../../../panel/properties/values";
import { useWorkspace } from "../../../../workspace/store";
import { listOrNull, sameText } from "../format";
import { SchemaToolsContext } from "../schema-tools";
import { Chip, OptionMenu } from "./OptionMenu";
import type { TypeCellProps } from "./types";

/** Makes `text` an option of the cell's property, then runs `then` with the name it has. */
function useCreate({ def }: TypeCellProps) {
  const tools = useContext(SchemaToolsContext);
  // With no options in the schema, typed text is used as a value as it is.
  if (def.options.length === 0) return undefined;
  return (text: string, then: (name: string) => void) => {
    const name = text.trim();
    void tools.addOption(def.key, name).then((ok) => ok && then(def.options.find((o) => sameText(o, name)) ?? name));
  };
}

export function SelectCell(props: TypeCellProps) {
  const { value, def, editing, seed, label, anchor, save, finish } = props;
  const create = useCreate(props);
  const current = asText(value);
  return (
    <>
      {current && <Chip text={current} options={def.options} />}
      {editing && (
        <OptionMenu
          anchor={anchor}
          label={label}
          options={def.options}
          chosen={current ? [current] : []}
          multi={false}
          seed={seed}
          onPick={(option) => {
            save(option);
            finish(null, true);
          }}
          onCreate={
            create &&
            ((text) =>
              create(text, (name) => {
                save(name);
                finish(null, true);
              }))
          }
          onRemove={() => save(null)}
          onClose={finish}
        />
      )}
    </>
  );
}

export function MultiCell(props: TypeCellProps) {
  const { value, def, editing, seed, label, anchor, save, finish } = props;
  const create = useCreate(props);
  const items = asList(value);
  const has = (option: string) => items.some((i) => sameText(i, option));
  /** Writes `next`, unless it holds a value the list of options no longer has (the core would refuse the whole list): then says which. */
  const write = (next: string[], made?: string) => {
    const stale = def.options.length > 0 ? next.filter((v) => v !== made && !def.options.some((o) => sameText(o, v))) : [];
    if (stale.length === 0) return save(listOrNull(next));
    useWorkspace.getState().toast(`${def.key} still holds ${stale.join(", ")}, which ${stale.length === 1 ? "is" : "are"} no longer an option. Take ${stale.length === 1 ? "it" : "them"} off first, or add ${stale.length === 1 ? "it" : "them"} back as an option.`);
  };
  return (
    <>
      <span className="kasten-table-chips" title={items.join(", ") || undefined}>
        {items.map((item) => (
          <Chip key={item} text={item} options={def.options} />
        ))}
      </span>
      {editing && (
        <OptionMenu
          anchor={anchor}
          label={label}
          options={def.options}
          chosen={items}
          multi
          seed={seed}
          onPick={(option) => write(has(option) ? items.filter((i) => !sameText(i, option)) : [...items, option])}
          onCreate={create && ((text) => create(text, (name) => write([...items, name], name)))}
          onRemove={(option) => write(items.filter((i) => i !== option))}
          onClose={finish}
        />
      )}
    </>
  );
}
