// The line at the end of a group: "Type the next one, then Enter". The "+" in
// the group's header opens it, and left empty it goes again. The focus stays
// for the one after it.

import { useRef } from "react";

import { Icon } from "../../../ui/Icon";
import { leftEmpty } from "../../../ui/last-input";
import { useUnsent } from "../../workspace/unsent";

interface Props {
  group: string;
  name: string;
  /** Under which name its words are kept. */
  words: string;
  onAdd(group: string, title: string): Promise<boolean>;
  onHere(group: string): void;
  onLeave(): void;
}

export function NewTask({ group, name, words, onAdd, onHere, onLeave }: Props) {
  const [text, setText] = useUnsent(words);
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
    <div role="row" data-flip={`add ${group}`} className="kasten-ptasks-new">
      <div role="gridcell" className="contents">
        <Icon name="plus" className="size-3.5" />
        <input
          data-new-in={group}
          value={text}
          aria-label={`New task in ${name}`}
          placeholder="Type the next one, then Enter"
          onChange={(event) => setText(event.target.value)}
          onFocus={() => onHere(group)}
          onBlur={(event) => leftEmpty(event.currentTarget, onLeave)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              void add();
            } else if (event.key === "Escape") {
              event.stopPropagation();
              setText("");
              event.currentTarget.closest<HTMLElement>("[data-list-keys]")?.focus();
              onLeave();
            }
          }}
        />
      </div>
    </div>
  );
}
