// The sideways scroll bar of something wide that stands in a page: a table, a
// board, a timeline. It lies at the foot of what is in sight of it, where a
// hand finds it, and not only under its last line, which may be far below. It
// moves the box it belongs to, and moves along with it. The box hides its own
// bar (`scrollbar-width: none`), and nothing between it and what scrolls the
// page cuts off what reaches over its edge. What the box has at its head can
// stay in sight too (`ui-stays` in a `ui-across-box`, across.css).

import "./across.css";

import { useLayoutEffect, useRef, type RefObject } from "react";

export function AcrossBar({ of }: { of: RefObject<HTMLElement | null> }) {
  const bar = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = of.current;
    const el = bar.current;
    if (!box || !el) return;
    // Where both were put last. A scroll event that tells of that place is only the echo of it.
    let at = box.scrollLeft;
    const boxMoved = () => void (Math.abs(box.scrollLeft - at) >= 1 && (el.scrollLeft = at = box.scrollLeft));
    const barMoved = () => void (Math.abs(el.scrollLeft - at) >= 1 && (box.scrollLeft = at = el.scrollLeft));
    const measure = () => {
      const over = box.scrollWidth - box.clientWidth;
      box.style.setProperty("--tall", `${box.offsetHeight}px`);
      // The sizes are rounded: one more or less is none.
      el.toggleAttribute("data-needed", over > 1);
      // As far to go as the box has.
      room.current!.style.width = `${el.clientWidth + Math.max(0, over)}px`;
      el.scrollLeft = at = box.scrollLeft;
    };
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(box);
      for (const part of box.children) sizes.observe(part);
    };
    measure();
    watch();
    // A column more or less changes how wide it is, but no size of what was there.
    const parts = new MutationObserver(watch);
    parts.observe(box, { childList: true });
    box.addEventListener("scroll", boxMoved, { passive: true });
    el.addEventListener("scroll", barMoved, { passive: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
      box.removeEventListener("scroll", boxMoved);
      el.removeEventListener("scroll", barMoved);
    };
  }, [of]);
  // The arrow keys and the wheel move the box itself: nothing to stop at, or to read out.
  return (
    <div ref={bar} className="ui-across" aria-hidden="true" tabIndex={-1}>
      <div ref={room} />
    </div>
  );
}
