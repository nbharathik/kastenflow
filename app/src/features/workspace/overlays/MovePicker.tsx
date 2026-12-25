import "./palette/field.css";
import "./palette/picker.css";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useShell } from "../../../lib/store";
import { takeTyped } from "../../../shell/held-typing";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Modal } from "../../../ui/Modal";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt, projects } from "../tree";
import { goTo, placesFor, type Place } from "./move-places";

/** "Move to": Pages, any project or, for a page, another page to go inside,
 * filtered as you type, or a new project named by what is typed. A loose
 * page is "added to a project". */
export function MovePicker({ path }: { path: string }) {
  const notes = useWorkspace((s) => s.notes);
  const note = noteAt(notes, path);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  // What was typed while this was still loading comes first.
  useLayoutEffect(() => {
    const early = takeTyped();
    if (early) setQuery(early);
  }, []);
  const close = () => useShell.getState().setMoving(null);
  const loose = Boolean(note && !note.project && !note.parent);
  const places = useMemo(() => placesFor(notes, note, query), [notes, note, query]);
  // Where it is now cannot be picked, so the next place there is stands ready for Enter; a new project only when it is chosen.
  const first = places[0]?.here ? Math.max(0, places.findIndex((place) => !place.here && place.go.kind !== "create")) : 0;
  const current = Math.min(selected ?? first, Math.max(0, places.length - 1));
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  // The arrows can go past what is in view. The pointer cannot, so it moves nothing.
  const byKeys = useRef(false);
  useEffect(() => {
    if (byKeys.current) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
    byKeys.current = false;
  }, [current]);
  const step = (to: number) => {
    byKeys.current = true;
    setSelected(Math.max(0, Math.min(to, places.length - 1)));
  };
  const hint = note?.kind === "page" ? "a project or a page" : "a project";

  const pick = (place: Place) => {
    if (place.here) return;
    const { movingBy } = useShell.getState();
    close();
    if (movingBy) movingBy(place.go);
    else void goTo(path, place.go);
  };

  return (
    <Modal plain label="Move to" onClose={close} className="kasten-palette">
      <input
        autoFocus
        className="kasten-palette-input"
        placeholder={loose ? `Add to ${hint}, or name a new project…` : `Move “${note ? titleOf(note) : path}” to ${hint}…`}
        aria-label="Move to"
        aria-controls={`${id}-list`}
        aria-activedescendant={places.length > 0 ? `${id}-${current}` : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(null);
        }}
        onKeyDown={(e) => {
          // Enter that ends a composed word is the keyboard's, not a choice.
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") close();
          else if (e.key === "ArrowDown") step(current + 1);
          else if (e.key === "ArrowUp") step(current - 1);
          else if (e.key === "Enter") {
            // Only from a list that is drawn for what the field says now.
            if (places[current] && e.currentTarget.value === query) pick(places[current]!);
          } else return;
          e.preventDefault();
        }}
      />
      <div ref={list} id={`${id}-list`} className="kasten-palette-list" role="listbox" aria-label="Places">
        {projects(notes).length === 0 && !query.trim() && <p className="kasten-palette-empty">No projects yet. Type a name to make one.</p>}
        {places.map((place, i) => (
          <button
            key={place.key}
            id={`${id}-${i}`}
            type="button"
            role="option"
            aria-selected={i === current}
            disabled={place.here}
            className="kasten-palette-row"
            onMouseMove={() => setSelected(i)}
            onClick={() => pick(place)}
          >
            <span className="kasten-palette-icon" aria-hidden="true">
              <IconOrEmoji icon={place.icon} />
            </span>
            <span className="kasten-palette-text">
              <span className="kasten-palette-label">{place.label}</span>
              <span className="kasten-palette-detail">{place.detail}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
