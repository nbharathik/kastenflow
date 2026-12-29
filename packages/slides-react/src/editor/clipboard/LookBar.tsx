import { type JSX, useLayoutEffect, useRef, useState } from "react";

import type { EditorSession } from "../session/session.ts";
import { IconButton, TextButton } from "../ui/Button.tsx";
import { type LookOffer, closeLookOffer } from "./look-offer.ts";
import "./look-bar.css";

const GAP = 8;

/** Where the bar goes: under what was pasted, inside the part of the window the slide is in; along its bottom edge for slides. */
function placeFor(bar: HTMLElement, offer: LookOffer): { left: number; top: number } | null {
  const editor = bar.closest(".ks-editor");
  const stage = (editor?.querySelector(".ks-stage") ?? editor?.querySelector(".ks-center"))?.getBoundingClientRect();
  if (!stage) return null;
  const { offsetWidth: w, offsetHeight: h } = bar;
  const boxes = offer.kind === "elements" ? offer.ids.flatMap((id) => editor?.querySelector(`.ks-center [data-el="${CSS.escape(id)}"]`)?.getBoundingClientRect() ?? []) : [];
  const right = boxes.length > 0 ? Math.max(...boxes.map((box) => box.right)) : stage.left + (stage.width + w) / 2;
  const bottom = boxes.length > 0 ? Math.max(...boxes.map((box) => box.bottom)) : stage.bottom;
  return {
    left: Math.min(Math.max(right - w, stage.left + GAP), stage.right - w - GAP),
    top: Math.min(Math.max(bottom + GAP, stage.top + GAP), stage.bottom - h - GAP),
  };
}

/** The small bar beside something pasted from another deck: one press gives it the look it had there, and one more this deck's again. */
export function LookBar({ session, offer }: { session: EditorSession; offer: LookOffer }): JSX.Element {
  const bar = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const put = () => bar.current && setPlace(placeFor(bar.current, offer));
    put();
    window.addEventListener("resize", put);
    return () => window.removeEventListener("resize", put);
  }, [offer]);
  return (
    <div
      ref={bar}
      className="ks-look-bar"
      role="group"
      aria-label="How the paste looks"
      style={place ?? { visibility: "hidden" }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        closeLookOffer(session);
      }}
    >
      <TextButton data-ks-keep-focus="" onClick={() => offer.swap()}>
        {offer.own ? "Use this deck's look" : "Keep its own look"}
      </TextButton>
      <IconButton icon="x" label="Close" onClick={() => closeLookOffer(session)} />
    </div>
  );
}
