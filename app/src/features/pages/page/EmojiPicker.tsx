import { useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { EMOJI, randomEmoji, searchEmoji } from "./emoji";
import { Popup } from "./Popup";

interface EmojiPickerProps {
  /** The button that opens it, and closes it again. */
  anchor?: RefObject<HTMLElement | null>;
  onPick: (emoji: string) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Notion's icon picker: search, random, remove, and a grid by group. */
export function EmojiPicker({ anchor, onPick, onRemove, onClose }: EmojiPickerProps) {
  const [query, setQuery] = useState("");
  const found = query.trim() === "" ? null : searchEmoji(query);
  const grid = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** The arrows go over the icons as they stand; from the field, down goes to the first. */
  const move = (event: KeyboardEvent<HTMLElement>) => {
    if (!event.key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const all = [...(grid.current?.querySelectorAll<HTMLElement>(".kasten-emoji") ?? [])];
    const at = all.indexOf(event.target as HTMLElement);
    const here = all[at];
    if (!here && event.key !== "ArrowDown") return;
    event.preventDefault();
    // The icon over or under this one, in the line that `edge` is in.
    const inLine = (edge: HTMLElement | undefined) => all.findLast((el) => el.offsetTop === edge?.offsetTop && el.offsetLeft <= here!.offsetLeft) ?? edge;
    const to = !here
      ? all[0]
      : event.key === "ArrowRight"
        ? all[at + 1]
        : event.key === "ArrowLeft"
          ? all[at - 1]
          : event.key === "ArrowDown"
            ? inLine(all.find((el) => el.offsetTop > here.offsetTop))
            : (inLine(all.findLast((el) => el.offsetTop < here.offsetTop)) ?? field.current);
    to?.focus();
  };
  const button = (emoji: string) => (
    <button key={emoji} type="button" className="kasten-emoji" onClick={() => onPick(emoji)} aria-label={emoji}>
      {emoji}
    </button>
  );

  return (
    <Popup label="Page icon" className="kasten-emoji-picker" anchor={anchor} onClose={onClose}>
      <div className="kasten-popup-bar" onKeyDown={move}>
        <input
          ref={field}
          autoFocus
          className="kasten-popup-search"
          placeholder="Filter…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || !found?.[0]) return;
            event.preventDefault();
            onPick(found[0]);
          }}
          aria-label="Filter emoji"
        />
        <button type="button" className="kasten-popup-button" onClick={() => onPick(randomEmoji())}>
          Random
        </button>
        <button type="button" className="kasten-popup-button" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div ref={grid} className="kasten-emoji-scroll" onKeyDown={move}>
        {found ? (
          found.length > 0 ? (
            <div className="kasten-emoji-grid">{found.map(button)}</div>
          ) : (
            <p className="kasten-popup-empty">No emoji found</p>
          )
        ) : (
          EMOJI.map((group) => (
            <section key={group.title}>
              <h3 className="kasten-popup-heading">{group.title}</h3>
              <div className="kasten-emoji-grid">{group.items.map(([emoji]) => button(emoji))}</div>
            </section>
          ))
        )}
      </div>
    </Popup>
  );
}
