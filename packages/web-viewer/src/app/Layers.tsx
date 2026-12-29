// The screens as layers, one over the other. A new one slides in from where
// the person is going and the one below stays as it was, so going back finds
// a list at the same place. In a wide window lists stand beside what is read.

import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Place, Trail } from "./nav";
import { isDetail, isTab, TABS } from "./routes";
import { ScreenOf } from "./screens";

/** Screens kept as they were below the present one. */
const KEPT = 8;
const MOVE = 200;
const CURVE = "cubic-bezier(0.2, 0, 0, 1)";

export const WIDE = "(min-width: 900px)";

export function useWide(): boolean {
  const query = matchMedia(WIDE);
  return useSyncExternalStore(
    (changed) => {
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => query.matches,
  );
}

/** The layers that are to be seen: one on a phone, a list and what is read in a wide window. */
export function seen(trail: Trail, wide: boolean): Place[] {
  const top = trail.places.at(-1)!;
  if (!wide) return [top];
  const list = trail.places.findLast((place) => !isDetail(place.route));
  const detail = trail.places.findLast((place) => isDetail(place.route));
  return [list ?? { key: "notes", route: { at: "notes" } }, ...(detail ? [detail] : [])];
}

export function Layers({ trail, wide }: { trail: Trail; wide: boolean }) {
  const shown = seen(trail, wide);
  const before = useRef<Place[]>(shown);
  const [tabs, setTabs] = useState<readonly Place[]>([]);
  const [leaving, setLeaving] = useState<Place | null>(null);
  const top = shown.at(-1)!;

  // The start of every tab that was visited stays, with its scroll and what was typed in it.
  const roots = shown.filter((place) => isTab(place.route) && !tabs.some((tab) => tab.key === place.key));
  if (roots.length > 0) setTabs([...tabs, ...roots]);

  const last = before.current.at(-1)!;
  const changed = last.key !== top.key;
  // The screen one is going back from has to be there until it is out of sight.
  if (changed && !wide && leaving?.key !== last.key && !trail.shown) setLeaving(last);
  useLayoutEffect(() => {
    before.current = shown;
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(null), MOVE + 40);
    return () => clearTimeout(timer);
  }, [leaving]);

  const layers = new Map<string, Place>();
  for (const place of [...tabs, ...roots, ...trail.places.filter((p) => !isTab(p.route)).slice(-KEPT), ...(leaving ? [leaving] : []), ...shown]) layers.set(place.key, place);
  return (
    <div className="layers">
      {[...layers.values()].map((place) => (
        <Layer key={place.key} place={place} shown={shown.some((one) => one.key === place.key)} leaving={leaving?.key === place.key} trail={trail} wide={wide} from={last} />
      ))}
      {wide && !shown.some((place) => isDetail(place.route)) && <div className="layer detail nothing-open">Choose a note to read it here.</div>}
    </div>
  );
}

function Layer({ place, shown, leaving, trail, wide, from }: { place: Place; shown: boolean; leaving: boolean; trail: Trail; wide: boolean; from: Place }) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(false);
  const focused = useRef<HTMLElement | null>(null);
  // Which way it comes or goes is settled when that begins, not when it is drawn again.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || was.current === shown) return;
    was.current = shown;
    // Where it was left when it went away counts no more.
    for (const one of element.getAnimations()) one.cancel();
    if (!shown) {
      focused.current = element.contains(document.activeElement) ? (document.activeElement as HTMLElement) : focused.current;
      if (leaving && !wide) move(element, trail, false, place, from);
      return;
    }
    if (trail.way !== "none") {
      if (!trail.shown) move(element, trail, true, place, from, wide);
      // The focus follows the eye: into a new screen, or back to where it was. A field that asks for it itself wins.
      const to = trail.way === "back" && focused.current?.isConnected ? focused.current : element.querySelector<HTMLElement>("[data-focus]");
      if (to && !(wide && isDetail(from.route) && !isDetail(place.route))) to.focus({ preventScroll: true });
    }
  }, [shown, leaving, trail, wide, place, from]);
  return (
    <div ref={box} className={`layer ${isDetail(place.route) ? "detail" : "list"}`} data-shown={shown || undefined} data-leaving={(leaving && !shown) || undefined} inert={!shown}>
      <Still place={place} shown={shown} />
    </div>
  );
}

/** A screen is only drawn anew for its own reasons, not because another one moved. */
const Still = memo(
  ({ place, shown }: { place: Place; shown: boolean }) => <ScreenOf route={place.route} shown={shown} />,
  (a, b) => a.place.key === b.place.key && a.shown === b.shown,
);

function move(element: HTMLElement, trail: Trail, coming: boolean, place: Place, from: Place, wide = false): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (wide) {
    element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, easing: CURVE });
    return;
  }
  if (trail.way === "across") {
    const order = (route: Place["route"]) => (TABS as readonly string[]).indexOf(route.at);
    if (!coming) return;
    const side = order(place.route) >= order(from.route) ? 1 : -1;
    element.animate([{ transform: `translateX(${side * 18}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 140, easing: CURVE });
    return;
  }
  const forward = trail.way === "forward";
  const away = forward === coming ? "translateX(100%)" : "translateX(-24%)";
  const frames = [{ transform: away }, { transform: "none" }];
  element.animate(coming ? frames : frames.reverse(), { duration: MOVE, easing: CURVE, fill: coming ? "none" : "forwards" });
}

