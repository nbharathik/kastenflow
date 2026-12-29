import type { Crop } from "@kasten-slides/wasm";
import { type CSSProperties, type JSX, type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { isAnimationPath } from "../../animation/find.ts";
import { isCover } from "../../render/cover.ts";
import { adjustFilter } from "../../render/image-look.ts";
import { coverCrop } from "../gallery/crop.ts";
import type { EditorSession } from "../session/session.ts";
import { type Box, type Side, cropEdge, mirrored, movePicture, turnedWith, wholePicture } from "./crop.ts";
import { cropMode } from "./crop-mode.ts";
import "./aids.css";

const SIDES: readonly Side[] = ["left", "top", "right", "bottom"];

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** What a drag has made of the picture so far: its frame, and its crop as it is seen. */
interface Cropped {
  box: Box;
  crop: Crop | null;
}

/**
 * Crop mode for the picture whose id the mode names: the whole picture, dim where it is cut, with a handle on each edge of its frame, dragged
 * inward to hide more and outward to show it again. The picture itself is dragged, or moved with the arrow keys, behind the frame. Enter or
 * Escape (or another selection) finishes. The box and the crop change together, as one step of undo, when the pointer is let go.
 */
export function CropLayer({ session, zoom }: { session: EditorSession; zoom: number }): JSX.Element | null {
  const id = useSyncExternalStore(cropMode.subscribe, cropMode.get, cropMode.get);
  const element = id ? session.slide.elements.find((e) => e.id === id) : undefined;
  const [live, setLive] = useState<Cropped | null>(null);
  const [natural, setNatural] = useState<{ src: string; w: number; h: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Where a drag of the picture began, measured along its edges. */
  const from = useRef<{ x: number; y: number } | null>(null);
  const selected = session.state.selection.length === 1 && session.state.selection[0] === id;
  const mine = element?.type === "image" && selected;
  // Leaving the picture (selecting something else, or it going away) ends the mode. A deck open beside this one, which never had the
  // picture, leaves the mode alone.
  const had = useRef(false);
  useEffect(() => {
    if (had.current && !mine) cropMode.set(null);
    had.current = id !== null && mine;
  }, [id, mine]);
  useEffect(() => {
    if (id) root.current?.focus({ preventScroll: true });
  }, [id]);
  const box = element ? session.elements.boxOf(element) : null;
  if (!id || element?.type !== "image" || !box) return null;
  // A picture that only fills its slot is cut by the slot, not by a crop of its own: that cut is where cropping starts from.
  const filled = !element.crop && isCover(element) && natural?.src === element.src ? coverCrop(natural, box) : null;
  const crop = mirrored(element.crop ?? filled, element);
  const now: Cropped = live ?? { box, crop };

  /** The pointer in slide units, along the picture's own edges: a turned picture is measured as if it stood upright. */
  const at = (event: PointerEvent): { x: number; y: number } => {
    const rect = root.current?.parentElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const t = (-(element.rotation ?? 0) * Math.PI) / 180;
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    const [dx, dy] = [(event.clientX - rect.left) / zoom - cx, (event.clientY - rect.top) / zoom - cy];
    return { x: cx + dx * Math.cos(t) - dy * Math.sin(t), y: cy + dx * Math.sin(t) + dy * Math.cos(t) };
  };
  const keep = (next: Cropped): void => session.aids.setCrop(session.slide.id, id, turnedWith(next.box, box, element.rotation), mirrored(next.crop, element));
  const grab = (event: PointerEvent): void => {
    event.stopPropagation();
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    from.current = at(event);
  };
  const follow = (event: PointerEvent, side: Side | null): void => {
    const start = from.current;
    if (!start || event.buttons === 0) return;
    const to = at(event);
    if (side) setLive(cropEdge(box, crop, side, side === "left" || side === "right" ? to.x : to.y));
    else setLive({ box, crop: movePicture(box, crop, to.x - start.x, to.y - start.y) });
  };
  const drop = (): void => {
    from.current = null;
    setLive(null);
    // A press that went nowhere changed nothing.
    if (live) keep(live);
  };
  const callOff = (): void => {
    from.current = null;
    setLive(null);
  };

  const place = (b: Box): CSSProperties => ({ left: (b.x - box.x) * zoom, top: (b.y - box.y) * zoom, width: b.w * zoom, height: b.h * zoom });
  const whole = wholePicture(now.box, now.crop);
  // An animation is drawn in the deck's colours by the slide itself, so it keeps its own drawing and has only the frame laid over it.
  const src = isAnimationPath(element.src) ? undefined : session.host.imageUrl(element.src);
  const look: CSSProperties = {
    filter: adjustFilter(element.style?.adjust),
    transform: element.flipH || element.flipV ? `scale(${element.flipH ? -1 : 1}, ${element.flipV ? -1 : 1})` : undefined,
  };

  return (
    <div
      ref={root}
      className="ks-crop"
      tabIndex={-1}
      role="group"
      aria-label="Crop the picture: drag an edge or the picture, arrows move the picture, Enter or Escape when done"
      data-chrome=""
      style={{ left: box.x * zoom, top: box.y * zoom, width: box.w * zoom, height: box.h * zoom, transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined }}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        const arrow = ARROWS[event.key];
        const done = event.key === "Enter" || event.key === "Escape";
        if (!done && (!arrow || event.ctrlKey || event.metaKey || event.altKey)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape" && from.current) callOff();
        else if (done) cropMode.set(null);
        else if (arrow) {
          const step = event.shiftKey ? 10 : 1;
          const next = movePicture(box, crop, arrow[0] * step, arrow[1] * step);
          if (JSON.stringify(next) !== JSON.stringify(crop)) keep({ box, crop: next });
        }
      }}
    >
      {src ? (
        <div className="ks-crop-whole" style={place(whole)}>
          <img src={src} alt="" draggable={false} style={look} onLoad={(event) => setNatural({ src: element.src, w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })} />
        </div>
      ) : null}
      <div className="ks-crop-frame" style={place(now.box)} onPointerDown={grab} onPointerMove={(event) => follow(event, null)} onPointerUp={drop} onPointerCancel={callOff}>
        {src ? (
          <div className="ks-crop-shown">
            <img src={src} alt="" draggable={false} style={{ ...look, left: (whole.x - now.box.x) * zoom, top: (whole.y - now.box.y) * zoom, width: whole.w * zoom, height: whole.h * zoom }} />
          </div>
        ) : null}
        {SIDES.map((side) => (
          <span key={side} className="ks-crop-handle" data-side={side} onPointerDown={grab} onPointerMove={(event) => {
            event.stopPropagation();
            follow(event, side);
          }} />
        ))}
      </div>
    </div>
  );
}
