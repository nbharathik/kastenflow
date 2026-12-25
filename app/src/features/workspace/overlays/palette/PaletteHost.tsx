// The window of Ctrl+K as it is in the first moment: the card and its field,
// small enough to be there from the start. The field takes the keyboard at
// once and is never drawn anew, so what is typed before the rest has loaded
// is simply in it. Keys that need the rows (Enter, the arrows, Tab) are held
// until the rows are there, and then done in order.

import "./field.css";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";

import { useShell } from "../../../../lib/store";
import { tabFace } from "../../../../shell/tab-face";
import { Icon } from "../../../../ui/Icon";
import { Modal } from "../../../../ui/Modal";
import { useBoards } from "../../../boards/store";
import type { MeaningApi } from "../../../meaning/client";
import { useDecks } from "../../../slides/store";
import { useSources } from "../../../sources/store";
import { samePlace } from "../../layout";
import { usePrefs } from "../../prefs";
import { useWorkspace } from "../../store";
import type { PaletteKey, PaletteProps } from "../Palette";

export const LIST_ID = "kasten-palette-results";

const load = () => import("../Palette").then((m) => m.Palette);
let loading: ReturnType<typeof load> | null = null;
let loaded: ComponentType<PaletteProps> | null = null;

/** Loads all but the field, once. One that failed can be tried again. */
export function loadPalette(): Promise<ComponentType<PaletteProps>> {
  return (loading ??= load().then(
    (Palette) => (loaded = Palette),
    (err: unknown) => {
      loading = null;
      throw err;
    },
  ));
}

const HELD = new Set(["Enter", "Tab", "ArrowDown", "ArrowUp", "PageDown", "PageUp"]);

export function PaletteHost({ meaning }: { meaning?: MeaningApi }) {
  const open = useShell((s) => s.paletteOpen);
  return open ? <PaletteWindow meaning={meaning} /> : null;
}

/** Longer than this is a passage somebody marked, not words to look for. */
const PICKED_MAX = 80;

function pickedWords(): string | null {
  const words = window.getSelection()?.toString().replace(/\s+/g, " ").trim() ?? "";
  return words.length > 1 && words.length <= PICKED_MAX ? words : null;
}

/** The name of the page, whiteboard or deck in front: what the box offers first is about it. */
function useOpenName(): string | null {
  const place = useWorkspace((s) => s.place);
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const sources = useSources((s) => s.list);
  return useMemo(() => (place.path ? tabFace(place, notes, boards, sources ?? [], decks).title : null), [place, notes, boards, sources, decks]);
}

function PaletteWindow({ meaning }: { meaning?: MeaningApi }) {
  const asked = useShell((s) => s.paletteQuery);
  const [query, setQuery] = useState(asked);
  const [was, setWas] = useState(asked);
  // Asked to look for something else while it is open.
  if (was !== asked) {
    setWas(asked);
    setQuery(asked);
  }
  // Read before the field takes the focus, and with it the selection.
  const [picked] = useState(pickedWords);
  const [Palette, setPalette] = useState(() => loaded);
  const ready = useWorkspace((s) => s.ready);
  const beside = usePrefs((s) => s.palettePreview);
  const name = useOpenName();
  const field = useRef<HTMLInputElement>(null);
  const press = useRef<((key: PaletteKey) => boolean) | null>(null);
  const held = useRef<PaletteKey[]>([]);

  // Going somewhere from here goes there with the keys too, not back to the row or button the box was opened on.
  useEffect(() => {
    const from = useWorkspace.getState().place;
    return () =>
      queueMicrotask(() => {
        const held = document.activeElement;
        if (!(held instanceof HTMLElement) || held === document.body || held.closest('[aria-modal="true"]') || samePlace(useWorkspace.getState().place, from)) return;
        if (held.hasAttribute("data-focus-rests")) return;
        held.dataset.focusRests = "";
        held.addEventListener("blur", () => delete held.dataset.focusRests, { once: true });
      });
  }, []);

  useEffect(() => {
    if (Palette) return;
    let gone = false;
    loadPalette().then(
      (all) => !gone && setPalette(() => all),
      () => {
        if (gone) return;
        useShell.getState().setPalette(false);
        useWorkspace.getState().toast("Search could not be opened", { failed: true, again: () => useShell.getState().setPalette(true) });
      },
    );
    return () => {
      gone = true;
    };
  }, [Palette]);

  return (
    <Modal plain label="Search and commands" onClose={() => useShell.getState().setPalette(false)} className={`kasten-palette is-search${beside ? " has-preview" : ""}`}>
      <div className="kasten-palette-field">
        <Icon name="search" />
        <input
          ref={field}
          autoFocus
          className="kasten-palette-input"
          placeholder="Search everything (+ keeps a note, > lists commands)"
          role="combobox"
          aria-label="Search"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={LIST_ID}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            // Words after a held Enter came too late for it.
            if (held.current.some((k) => k.key === "Enter")) return;
            held.current = [];
            setQuery(e.target.value);
          }}
          onKeyDown={(e) => {
            // Enter and the arrows belong to an input method while it composes.
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (press.current) {
              if (press.current(e)) e.preventDefault();
            } else if (HELD.has(e.key)) {
              e.preventDefault();
              held.current.push(e);
            }
          }}
        />
        {name && (
          <span className="kasten-palette-chip" title={name}>
            {name}
          </span>
        )}
      </div>
      {Palette && ready && <Palette query={query} setQuery={setQuery} picked={picked} field={field} press={press} held={held} meaning={meaning} />}
    </Modal>
  );
}
