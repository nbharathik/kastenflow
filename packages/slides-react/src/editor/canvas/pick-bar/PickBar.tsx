import { type Item, type Rect, boundsOf } from "@kasten-slides/canvas";
import type { Element } from "@kasten-slides/wasm";
import { type JSX, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { cropMode } from "../../aids/crop-mode.ts";
import { textOf } from "../../panels/format/values.ts";
import type { EditorSession } from "../../session/session.ts";
import type { EditorUi } from "../../ui-state.ts";
import { itemsOf } from "../geometry.ts";
import { onScreen } from "../move-handle.ts";
import { useVisibleArea } from "../visible-area.ts";
import { barFor } from "./kinds.tsx";
import { BESIDE, placeBar } from "./place.ts";
import { useSelectedWords } from "./selected-words.ts";
import "./pick-bar.css";

interface PickBarProps {
  session: EditorSession;
  ui: EditorUi;
  /** Pixels on screen per slide unit. */
  zoom: number;
  /** What is picked, with its place on the slide. */
  selected: readonly { item: Item; element: Element }[];
  /** The box round several picked things. */
  group: Rect | null;
}

/** Whether there are words in it that a reader would miss under the bar. */
function holdsWords(element: Element): boolean {
  const text = textOf(element);
  if (text) return text.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.t.trim() !== "" || run.field));
  return !["text", "shape", "image", "line", "connector"].includes(element.type);
}

/** The buttons and fields the arrow keys go between. */
const STOPS = "button:not(:disabled), input:not(:disabled)";

/**
 * What is used most on what is picked, where the eye is: a small bar over the page (never in the slide, so in no thumbnail and no export).
 * With a text box open it is there only while words are selected. Alt+F10 goes to it, the arrows move in it and Escape goes back. The
 * canvas leaves it out while something is dragged, so a drag draws nothing for it.
 */
export function PickBar({ session, ui, zoom, selected, group }: PickBarProps): JSX.Element {
  const layer = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const area = useVisibleArea(layer, zoom);
  const { editing } = session.state;
  const words = useSelectedWords(layer, editing !== null, zoom);
  const cropping = useSyncExternalStore(cropMode.subscribe, cropMode.get, cropMode.get);
  const [size, setSize] = useState({ w: 0, h: 34 });

  const only = selected.length === 1 ? selected[0] : undefined;
  const block = group ?? (only ? boundsOf(only.item) : null);
  const thing = editing !== null ? words : block ? onScreen(block, zoom) : null;
  const elements = selected.map(({ element }) => element);
  const shown = thing ? barFor({ session, ui, elements, writing: editing !== null, cropping: cropping !== null }) : null;

  const { scope } = session;
  const others = useMemo(() => {
    const picked = new Set(selected.map(({ item }) => item.id));
    const wordy = new Set(scope.filter((element) => !picked.has(element.id) && holdsWords(element)).map((element) => element.id));
    return itemsOf(session).flatMap((item) => (wordy.has(item.id) ? [onScreen(boundsOf(item), zoom)] : []));
  }, [session, scope, selected, zoom]);
  const at =
    thing && shown
      ? placeBar({ thing, size, area, words: others, mayCover: editing === null && !elements.some(holdsWords), ...(editing !== null ? { above: BESIDE } : {}) })
      : null;

  // The bar's own width decides where it fits: it is known once it is drawn, before the page is shown.
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node) return;
    const next = { w: node.offsetWidth, h: node.offsetHeight || 34 };
    setSize((now) => (now.w === next.w && now.h === next.h ? now : next));
  });

  // Alt+F10 is the usual key for the bar of what is being worked on.
  useEffect(() => {
    const toBar = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "F10" || !event.altKey || event.ctrlKey || event.metaKey) return;
      const editor = layer.current?.closest(".ks-editor, .ks-stage");
      const first = bar.current?.hidden === false ? bar.current.querySelector<HTMLElement>(STOPS) : null;
      if (!first || !editor?.contains(document.activeElement)) return;
      event.preventDefault();
      first.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", toBar);
    return () => document.removeEventListener("keydown", toBar);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // The bar stands in the stage, whose keys act on the slide: Delete or a letter on a button is not meant for it. Chords and F6 go on.
    if (!event.ctrlKey && !event.metaKey && !/^F\d+$/.test(event.key)) event.stopPropagation();
    const { target } = event;
    if (!(target instanceof HTMLElement) || !bar.current?.contains(target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (ui.state.text) ui.state.text.focus();
      else layer.current?.closest<HTMLElement>(".ks-stage")?.focus({ preventScroll: true });
      return;
    }
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0 || target instanceof HTMLInputElement) return;
    const all = [...bar.current.querySelectorAll<HTMLElement>(STOPS)];
    event.preventDefault();
    all[(all.indexOf(target) + step + all.length) % all.length]?.focus({ preventScroll: true });
  };

  return (
    <div ref={layer} className="ks-pickbar-layer">
      {shown ? (
        <div
          ref={bar}
          className="ks-selbar"
          role="toolbar"
          aria-label={shown.label}
          data-selbar=""
          data-ks-keep-focus=""
          hidden={at === null}
          style={at ? { left: at.x, top: at.y } : undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={onKeyDown}
        >
          {shown.tools}
        </div>
      ) : null}
    </div>
  );
}
