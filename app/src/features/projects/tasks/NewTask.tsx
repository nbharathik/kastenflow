// The last line of a group: "Type the next one, then Enter". The focus stays
// for the one after it.

import { useRef, useState } from "react";

import { Icon } from "../../../ui/Icon";

interface Props {
  group: string;
  name: string;
  onAdd(group: string, title: string): Promise<boolean>;
}

export function NewTask({ group, name, onAdd }: Props) {
  const [text, setText] = useState("");
  const busy = useRef(false);
  const add = async () => {
    const title = text;
    if (!title.trim() || busy.current) return;
    busy.current = true;
    // Empty at once, for the next one; what could not be made comes back.
    setText("");
    const made = await onAdd(group, title);
    busy.current = false;
    if (!made) setText((now) => now || title);
  };
  return (
    <div role="row" className="kasten-ptasks-new">
      <div role="gridcell" className="contents">
        <Icon name="plus" className="size-3.5" />
        <input
          data-new-in={group}
          value={text}
          aria-label={`New task in ${name}`}
          placeholder="Type the next one, then Enter"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              void add();
            } else if (event.key === "Escape") {
              event.stopPropagation();
              setText("");
              event.currentTarget.closest<HTMLElement>("[data-list-keys]")?.focus();
            }
          }}
        />
      </div>
    </div>
  );
}
