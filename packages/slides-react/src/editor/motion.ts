// Whether the editor moves: slides slide into place when they are reordered, handles fade in, a transition is
// previewed. The host decides. Kasten sets `data-motion` on the page (`off` when its motion setting is off, and then
// every duration of its tokens is nothing); with no setting the computer's own "reduce motion" decides. How long a
// thing moves is the host's token too: `--ks-base` on the editor (Kasten maps its `--motion-base` to it).

/** How long a thing the editor moves takes when the host gives no token, in milliseconds. */
export const MOVE_MS = 160;
/** The longer and the shorter times, for the same case. */
export const SLOW_MS = 200;
export const FAST_MS = 90;

/** What a change may show: things that move, a short fade where the computer asks for less motion, or nothing (the setting is off). */
export function motionKind(): "move" | "fade" | null {
  if (typeof document === "undefined") return null;
  const { motion, motionReduced } = document.documentElement.dataset;
  if (motion === "on") return "move";
  if (motion === "off") return motionReduced === undefined ? null : "fade";
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "fade" : "move";
}

/** Whether things move. */
export function motionOn(): boolean {
  return motionKind() === "move";
}

/** `ms`, or no time at all while nothing moves. */
export function motionMs(ms: number): number {
  return motionOn() ? ms : 0;
}

/** A CSS time such as `140ms` or `0.2s` in milliseconds; null for anything else. */
export function milliseconds(text: string): number | null {
  const match = /^\s*(-?\d*\.?\d+)\s*(ms|s)\s*$/.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return match[2] === "s" ? value * 1000 : value;
}

/**
 * How long something that moves takes on `node`: the host's `--ks-base` token there, else `MOVE_MS`; nothing while the host's
 * motion is off. A token of nothing (`0ms`, which is what the host's tokens are while its motion setting is off) is nothing.
 */
export function moveMs(node: Element): number {
  return tokenMs(node, "--ks-base", MOVE_MS);
}

/** How long the larger things take (the whole slide's zoom): the host's `--ks-slow`, else `SLOW_MS`; nothing while the host's motion is off. */
export function slowMs(node: Element): number {
  return tokenMs(node, "--ks-slow", SLOW_MS);
}

/** How long a small answer takes (a handle, an outline): the host's `--ks-fast`, else `FAST_MS`; nothing while the host's motion is off. */
export function fastMs(node: Element): number {
  return tokenMs(node, "--ks-fast", FAST_MS);
}

function tokenMs(node: Element, token: string, fallback: number): number {
  if (motionKind() === null) return 0;
  let value: number | null = null;
  try {
    value = milliseconds(getComputedStyle(node).getPropertyValue(token));
  } catch {
    // No styles to read: the usual time.
  }
  return Math.max(value ?? fallback, 0);
}

/** The easing of the host's motion tokens (Kasten's `--ease-standard`): quick to start, long to settle. The same curve is `--ks-ease` in the stylesheets. */
export const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/** The frames with their fade alone; null when they only move. */
function faded(keyframes: readonly Keyframe[]): Keyframe[] | null {
  const frames = keyframes.flatMap(({ opacity }) => (opacity === undefined ? [] : [{ opacity }]));
  return frames.length === keyframes.length ? frames : null;
}

/**
 * Plays an animation on `node` when there is motion and the browser can (`Element.animate`), and answers it; null otherwise.
 * Where the computer asks for less motion, only a fade in it is played, and shortly. It never throws: a node that cannot be
 * animated just does not move.
 */
export function play(node: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  const kind = motionKind();
  const frames = kind === "fade" ? faded(keyframes) : keyframes;
  if (kind === null || frames === null || typeof node.animate !== "function") return null;
  try {
    return node.animate(frames, kind === "fade" ? { ...options, duration: Math.min(Number(options.duration) || 0, FAST_MS) } : options);
  } catch {
    return null;
  }
}

/** The passages under way, by what comes or goes. */
const passing = new WeakMap<Element, Animation>();

/**
 * Lets `node` come in from `side` (a `translate`) or go out to it. By its whole width (`100% 0`) it slides over the edge of its room, which
 * cuts it off meanwhile (`data-passing`); from a little beside its place (`12px 0`) it fades as well. Asked again half-way, it turns round
 * from where it is seen. Gone, it stays unseen until it is taken off the page. Answers null when nothing moves.
 */
export function pass(node: HTMLElement, coming: boolean, side: string): Animation | null {
  const under = passing.get(node);
  const away = { opacity: side.includes("%") && motionOn() ? 1 : 0, translate: side };
  const here = { opacity: 1, translate: "0 0" };
  let from: Keyframe = coming ? away : here;
  if (under) {
    const { opacity, translate } = getComputedStyle(node);
    from = { opacity, translate: translate === "none" ? "0 0" : translate };
    under.cancel();
  }
  const passage = play(node, [from, coming ? here : away], { duration: slowMs(node), easing: EASE, fill: coming ? "none" : "forwards" });
  if (!passage) {
    passing.delete(node);
    return null;
  }
  passing.set(node, passage);
  const room = node.parentElement;
  room?.toggleAttribute("data-passing", true);
  const over = () => {
    if (passing.get(node) !== passage) return;
    room?.removeAttribute("data-passing");
    if (coming) passing.delete(node);
  };
  passage.finished.then(over, over);
  return passage;
}

/**
 * Leaves a copy of `node` in `where` that fades out as `node` is taken off the page. For what its parent takes away (a menu, a
 * dialog): the next press or key is already the page's, and nothing waits for the fade. `seen` is the part of the copy that fades,
 * when it is not all of it; `to` is where it goes meanwhile.
 */
export function leaveCopy(node: HTMLElement, where: Element | null, { seen, to, ms = moveMs(node) }: { seen?: string; to?: string; ms?: number } = {}): void {
  if (motionKind() === null || !where || !node.isConnected || typeof node.animate !== "function" || ms <= 0) return;
  const shown = (seen && node.querySelector<HTMLElement>(seen)) || node;
  const { opacity, scale } = getComputedStyle(shown);
  const copy = node.cloneNode(true) as HTMLElement;
  // A copy is not found, focused, pressed, read out or taken for an open menu, does not take a choice from fields of the same name, and
  // loads and plays nothing.
  for (const part of [copy, ...copy.querySelectorAll('[id], [name], [aria-modal], [aria-live], [role="dialog"], [role="menu"], [role="listbox"]')]) for (const name of ["id", "name", "aria-modal", "aria-live", "role"]) part.removeAttribute(name);
  for (const live of copy.querySelectorAll("iframe, video, audio")) live.remove();
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("inert", "");
  copy.dataset.ghost = "";
  copy.style.pointerEvents = "none";
  const scrolled = [node, ...node.querySelectorAll("*")].flatMap((part, at) => (part.scrollTop > 0 ? [{ at, top: part.scrollTop }] : []));
  // Still there a moment later (hidden with its tab, or mounted twice by a development build): nothing went.
  queueMicrotask(() => {
    if (node.isConnected || !where.isConnected) return;
    where.append(copy);
    if (scrolled.length > 0) {
      const parts = [copy, ...copy.querySelectorAll("*")];
      for (const { at, top } of scrolled) parts[at]!.scrollTop = top;
    }
    const fading = (seen && copy.querySelector<HTMLElement>(seen)) || copy;
    const fade = play(fading, [{ opacity, scale }, { opacity: 0, scale, ...(to ? { translate: to } : {}) }], { duration: ms, easing: EASE, fill: "forwards" });
    const gone = () => copy.remove();
    if (fade) fade.finished.then(gone, gone);
    else gone();
  });
}
