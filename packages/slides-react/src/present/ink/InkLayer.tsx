// The ink over a slide: its strokes, the stroke being drawn, and the other window's laser, in one picture the size of the slide. The picture
// is a unit wide and as tall as the slide's proportions say, so a stroke is the same shape at any size. While a pen is in hand, or the
// laser is on, the picture takes the pointer; otherwise it lets the show have it.

import { type JSX, type PointerEvent, memo, useRef, useSyncExternalStore } from "react";

import type { Stroke } from "./model.ts";
import type { InkStore } from "./store.ts";
import "./ink.css";

export interface InkLayerProps {
  store: InkStore;
  /** The slide's height over its width. */
  aspect: number;
}

// A stroke that is done does not change, so only the one being drawn is worked out as the pen moves.
const Line = memo(function Line({ stroke, aspect }: { stroke: Stroke; aspect: number }): JSX.Element {
  const points: string[] = [];
  for (let i = 0; i + 1 < stroke.points.length; i += 2) points.push(`${stroke.points[i]},${(stroke.points[i + 1] ?? 0) * aspect}`);
  return <polyline className="ks-ink-stroke" data-tool={stroke.tool} data-color={stroke.color} points={points.join(" ")} strokeWidth={stroke.width} />;
});

/** Where the pen was between two frames, without the places less than two pixels from the one before: a stroke has room for a long line. */
export function passedPlaces<T extends { clientX: number; clientY: number }>(event: T, passed: readonly T[]): T[] {
  const taken: T[] = [];
  for (const one of passed) {
    const last = taken.at(-1);
    if (!last || Math.hypot(one.clientX - last.clientX, one.clientY - last.clientY) >= 2) taken.push(one);
  }
  return taken.length > 0 ? taken : [event];
}

export function InkLayer({ store, aspect }: InkLayerProps): JSX.Element {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  // Where the slide is on the screen while the pen is down: measured once, since asking after every piece of the line lays the page out again.
  const down = useRef<DOMRect | null>(null);
  const active = state.tool !== null || state.laser;

  const at = (event: { clientX: number; clientY: number }, box: DOMRect): [number, number] | null => {
    if (box.width <= 0 || box.height <= 0) return null;
    return [Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1), Math.min(Math.max((event.clientY - box.top) / box.height, 0), 1)];
  };
  const onDown = (event: PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0 || !state.tool) return;
    const box = event.currentTarget.getBoundingClientRect();
    const where = at(event, box);
    if (!where) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    down.current = box;
    store.begin(...where);
  };
  const onMove = (event: PointerEvent<SVGSVGElement>): void => {
    const box = down.current;
    if (box) {
      // A quick pen is in many places between two frames: with all of them a curve is a curve.
      const passed = passedPlaces(event.nativeEvent, event.nativeEvent.getCoalescedEvents?.() ?? []);
      store.extend(...passed.flatMap((one) => at(one, box) ?? []));
      return;
    }
    const where = state.laser ? at(event, event.currentTarget.getBoundingClientRect()) : null;
    if (where) store.pointAt(...where);
  };
  const onUp = (): void => {
    if (!down.current) return;
    down.current = null;
    store.finish();
  };

  return (
    <svg
      className="ks-ink"
      data-active={active || undefined}
      data-tool={state.tool ?? (state.laser ? "laser" : undefined)}
      viewBox={`0 0 1 ${aspect}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => store.pointAway()}
      onClick={(event) => active && event.stopPropagation()}
    >
      {state.strokes.map((stroke) => (
        <Line key={stroke.id} stroke={stroke} aspect={aspect} />
      ))}
      {state.live ? <Line stroke={state.live} aspect={aspect} /> : null}
      {state.ownLaser ? <circle className="ks-ink-laser" cx={state.ownLaser.x} cy={state.ownLaser.y * aspect} r={0.009} /> : null}
      {state.remoteLaser ? <circle className="ks-ink-laser" cx={state.remoteLaser.x} cy={state.remoteLaser.y * aspect} r={0.009} /> : null}
    </svg>
  );
}
