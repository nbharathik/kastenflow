// Noticing that the computer slept, or that its clock was set. A beat counts
// the time between its own runs: a gap far longer than the beat (the laptop was
// asleep, so no timer ran) or one that runs backward (the clock was set back) is
// told to the window as a `kasten:wake` event, and to anyone listening.
//
// This is the one beat that does not rest while the window is hidden: it is
// what finds out that time passed. It does no work of its own and costs a
// comparison a minute. So that nobody waits for the next beat, the clock is also
// looked at when the person comes back: with the focus, a press or a key.

export const WAKE_EVENT = "kasten:wake";

/** How often the beat runs. A browser slows the timers of a hidden window to one a minute; a quicker beat would take that for a sleep. */
export const BEAT_MS = 60_000;
/** How far from a beat's due time counts as "the computer was away". */
export const GAP_MS = 30_000;

/** Tells the window the time jumped (a sleep, or the clock set). */
export function announceWake(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WAKE_EVENT));
}

/** Listens for `announceWake`; returns how to stop. */
export function onWake(run: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(WAKE_EVENT, run);
  return () => window.removeEventListener(WAKE_EVENT, run);
}

/** What a person does first when they are back at the computer. */
const BACK = ["focus", "pointerdown", "keydown"] as const;

/** Starts the beat; returns how to stop. Call once, for the window. */
export function watchWake(beat = BEAT_MS, gap = GAP_MS): () => void {
  let last = Date.now();
  const run = () => {
    const now = Date.now();
    const away = now - last - beat;
    last = now;
    if (away > gap || away < -gap) announceWake();
  };
  let timer = setInterval(run, beat);
  // Between two beats: only a beat that is overdue, or a clock set back before the last one, says something.
  const look = () => {
    const now = Date.now();
    if (now - last <= beat + gap && now - last >= -gap) return;
    last = now;
    // The next beat is a full one away again, or it would look like a clock set back.
    clearInterval(timer);
    timer = setInterval(run, beat);
    announceWake();
  };
  for (const name of BACK) window.addEventListener(name, look, { capture: true, passive: true });
  return () => {
    clearInterval(timer);
    for (const name of BACK) window.removeEventListener(name, look, { capture: true });
  };
}
