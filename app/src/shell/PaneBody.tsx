import { useEffect, useLayoutEffect, useRef } from "react";

import { TabContext } from "../features/workspace/pane-context";
import { PlaceContext, placeIn } from "../features/workspace/place-state";
import { useWorkspace } from "../features/workspace/store";
import type { Pane as PaneData, Tab } from "../features/workspace/tabs";
import { focusIsFree } from "../lib/focus";
import { scrollBack, type Scrolled } from "../lib/scroll-back";
import { TAB_DRAG } from "./TabStrip";
import { useViewEnter } from "./view-enter";
import { ViewOutlet } from "./ViewOutlet";

/** Where each tab's places were scrolled to, so Back returns there and a
 * new place starts at the top: the pane's own box (""), and each box inside
 * a view that names itself with `data-keep-scroll`. A page remembers its
 * place itself (`page/left-at.ts`): it is there only once its editor is. */
const scrolls = new Map<string, Map<string, Scrolled>>();
const MAX_SCROLLS = 300;

/** Pane boxes seen scrolled away from their top, from their scroll events:
 * reading scrollTop would lay out the page being opened. */
const moved = new WeakSet<HTMLElement>();

function keepScroll(key: string, name: string, { scrollTop: top, scrollLeft: left }: HTMLElement): void {
  const boxes = scrolls.get(key) ?? new Map<string, Scrolled>();
  scrolls.delete(key);
  scrolls.set(key, boxes);
  if (top === 0 && left === 0) boxes.delete(name);
  else boxes.set(name, { top, left });
  if (scrolls.size > MAX_SCROLLS) scrolls.delete(scrolls.keys().next().value!);
}

function useScrollMemory(key: string) {
  const scroller = useRef<HTMLDivElement>(null);
  // A tab kept ready runs this again when it is shown, which puts the scroll back (a hidden box forgets it).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const spots = new Map(scrolls.get(key));
    // Setting scrollTop lays the new page out at once; most pages open at
    // the top of a scroller that is already there.
    if (!spots.has("") && moved.has(el)) el.scrollTop = 0;
    // Views fill in a moment later: each box is scrolled once it can be.
    const stop = scrollBack(spots, (name) => (name === "" ? el : ([...el.querySelectorAll<HTMLElement>("[data-keep-scroll]")].find((box) => box.dataset.keepScroll === name) ?? null)));
    // Kept as the reader scrolls: by the time the view changes, the old
    // position has already been clamped to the new view's height.
    const onScroll = ({ target }: Event) => {
      if (!(target instanceof HTMLElement)) return;
      const name = target === el ? "" : target.dataset.keepScroll;
      if (name === undefined) return;
      if (target === el && el.scrollTop > 0) moved.add(el);
      else if (target === el) moved.delete(el);
      keepScroll(key, name, target);
    };
    // A scroll event does not bubble: boxes inside are heard on the way down.
    el.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      stop();
      el.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [key]);
  return scroller;
}

/** A hidden tab makes no sound: media pauses when its tab is put away. */
function usePauseWhenHidden(scroller: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = scroller.current;
    return () => el?.querySelectorAll<HTMLMediaElement>("video, audio").forEach((media) => media.pause?.());
  }, [scroller]);
}

/** Focus goes back to where it was in a tab when the tab is shown again, unless something else has it by then. */
function useFocusMemory(scroller: { current: HTMLElement | null }) {
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (last.current?.isConnected && focusIsFree()) last.current.focus({ preventScroll: true });
  }, []);
  return (event: { target: EventTarget }) => {
    if (event.target instanceof HTMLElement && scroller.current?.contains(event.target)) last.current = event.target;
  };
}

interface PaneBodyProps {
  pane: PaneData;
  tab: Tab;
  /** The pane was already showing something when this tab mounted: it fades in. */
  fadeOnMount: boolean;
  /** Dragging a tab near the right edge shows where it would split. */
  setDropping: (dropping: boolean) => void;
}

/** One tab's scroller and view. A tab kept ready is this, hidden, with its state. */
export function PaneBody({ pane, tab, fadeOnMount, setDropping }: PaneBodyProps) {
  const place = placeIn(tab.id, tab.place);
  const scroller = useScrollMemory(place);
  // The journal's days are one place as you move between them.
  useViewEnter(scroller, tab.place.view === "journal" ? placeIn(tab.id, { view: "journal" }) : place, fadeOnMount);
  usePauseWhenHidden(scroller);
  const remember = useFocusMemory(scroller);
  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-auto"
      data-scroll-root
      onFocus={remember}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(TAB_DRAG)) return;
        const box = e.currentTarget.getBoundingClientRect();
        const near = e.clientX > box.right - 96;
        setDropping(near);
        if (near) e.preventDefault();
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const data = e.dataTransfer.getData(TAB_DRAG);
        if (!data) return;
        e.preventDefault();
        const { paneId, tabId } = JSON.parse(data) as { paneId: string; tabId: string };
        useWorkspace.getState().splitTab(paneId, tabId, pane.id);
      }}
    >
      <TabContext value={tab.id}>
        <PlaceContext value={place}>
          <ViewOutlet place={tab.place} />
        </PlaceContext>
      </TabContext>
    </div>
  );
}
