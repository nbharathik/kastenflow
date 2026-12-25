// The chat at the side of the pages: it slides in and out, and the pages
// beside it glide in step (lib/room-glide.ts). Turned from a pop-up into a
// column or back, it stays where its message box is, at the lower corner,
// and only the pages move over.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { motionKind, slide } from "../../lib/flip";
import { useSidePanel, windowRoom } from "../../lib/room-glide";
import type { ChatForm } from "./frame";

/** `shown`: it is on the page and not on its way out. */
export function useSideDock(dock: RefObject<HTMLElement | null>, form: ChatForm, shown: boolean): void {
  const last = useRef<{ form: ChatForm; seen: DOMRect | null }>({ form, seen: null });
  // While drawing, the window still shows it in its last form.
  if (last.current.form !== form) last.current = { form, seen: (shown && motionKind() === "slide" && dock.current?.getBoundingClientRect()) || null };
  // One that only changes its form does not come from the edge.
  useSidePanel(windowRoom, () => (last.current.seen ? null : dock.current), form === "side" && shown);
  useLayoutEffect(() => {
    const { seen } = last.current;
    last.current.seen = null;
    const el = dock.current;
    if (!seen?.width || !el) return;
    const now = el.getBoundingClientRect();
    slide(el, [{ translate: `${seen.right - now.right}px ${seen.bottom - now.bottom}px` }, { translate: "0 0" }], "slide");
  }, [dock, form]);
}
