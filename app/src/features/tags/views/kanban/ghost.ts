// The picture of a card that is carried: a copy that lies over the page,
// follows the pointer exactly and, let go, glides to where its card now is.

import { motionMs } from "../../../../lib/motion";

/** The time a card let go takes to its place (the base step). */
const SETTLE_MS = 140;
/** Attributes the copy must not carry: it is only a picture. */
const PICTURE_ONLY = ["id", "role", "tabindex", "aria-label", "aria-selected", "aria-current", "aria-checked", "data-card", "data-row", "data-flip", "data-pick", "data-current", "data-picked", "data-open"];

export interface Ghost {
  height: number;
  /** Puts its top left corner there, in the window. */
  to(left: number, top: number): void;
  /** Glides to where `card` is, or fades where there is none, and goes. `then` runs once. */
  settle(card: HTMLElement | null, then: () => void): void;
  /** Ends a glide at once. */
  drop(): void;
}

export function ghostOf(card: HTMLElement, count: number): Ghost {
  const box = card.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "kasten-kanban-ghost";
  el.setAttribute("aria-hidden", "true");
  const copy = card.cloneNode(true) as HTMLElement;
  for (const part of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) for (const name of PICTURE_ONLY) part.removeAttribute(name);
  copy.style.width = `${box.width}px`;
  el.append(copy);
  if (count > 1) {
    const badge = document.createElement("span");
    badge.className = "kasten-kanban-ghost-count";
    badge.textContent = String(count);
    el.append(badge);
  }
  let at = { left: box.left, top: box.top };
  const move = (left: number, top: number) => {
    at = { left, top };
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  };
  move(box.left, box.top);
  document.body.append(el);
  let done: (() => void) | null = null;
  const drop = () => {
    el.remove();
    const then = done;
    done = null;
    then?.();
  };
  return {
    height: box.height,
    to: move,
    drop,
    settle(target, then) {
      done = then;
      const ms = motionMs(SETTLE_MS);
      if (ms === 0 || typeof el.animate !== "function") return drop();
      const now = target?.getBoundingClientRect();
      const from = { transform: el.style.transform, opacity: 1 };
      const to = now ? { transform: `translate3d(${now.left}px, ${now.top}px, 0)`, opacity: 1 } : { transform: `translate3d(${at.left}px, ${at.top}px, 0)`, opacity: 0 };
      el.setAttribute("data-settling", "");
      const glide = el.animate([from, to], { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" });
      glide.onfinish = drop;
      glide.oncancel = drop;
    },
  };
}
