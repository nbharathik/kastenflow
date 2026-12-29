// What the presenter's toolbar may ask of the show, for this showing only: nothing here reaches the deck file. It travels as one
// message (`look`), is checked on arrival, and is applied to reveal.js and the page.

export interface ShowLook {
  /** The white screen, up or down. */
  white?: boolean;
  /** "End of show" on the screen, or the last slide again. */
  ended?: boolean;
  /** Full screen on or off. */
  fullscreen?: true;
  /** The mouse pointer hidden always, not only at rest. */
  cursor?: boolean;
  /** The slide number shown on the slide. */
  numbers?: boolean;
  loop?: boolean;
  /** Seconds before it moves on by itself; 0 for never. */
  auto?: number;
}

/** The longest wait for auto-advance, in seconds. */
export const MOST_AUTO = 3600;

const FLAGS = ["white", "ended", "cursor", "numbers", "loop"] as const;

/** The settings in what came, or null when there is none or one is of the wrong kind. */
export function readLook(value: unknown): ShowLook | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  const look: ShowLook = {};
  for (const key of FLAGS) {
    if (data[key] === undefined) continue;
    if (typeof data[key] !== "boolean") return null;
    look[key] = data[key];
  }
  if (data.fullscreen === true) look.fullscreen = true;
  if (data.auto !== undefined) {
    if (typeof data.auto !== "number" || !Number.isFinite(data.auto) || data.auto < 0 || data.auto > MOST_AUTO) return null;
    look.auto = data.auto;
  }
  return Object.keys(look).length > 0 ? look : null;
}

export interface LookTarget {
  reveal: { configure(config: Record<string, unknown>): void };
  stage: HTMLElement | null;
  chrome: { white(on?: boolean): boolean; fullscreen(): void };
  onEnded(on: boolean): void;
}

/** Puts a look on the running show. */
export function applyLook(look: ShowLook, { reveal, stage, chrome, onEnded }: LookTarget): void {
  if (look.white !== undefined) chrome.white(look.white);
  if (look.ended !== undefined) onEnded(look.ended);
  if (look.fullscreen) chrome.fullscreen();
  if (look.cursor !== undefined) stage?.classList.toggle("ks-show-nocursor", look.cursor);
  if (look.numbers !== undefined) reveal.configure({ slideNumber: look.numbers ? "c/t" : false });
  if (look.loop !== undefined) reveal.configure({ loop: look.loop });
  if (look.auto !== undefined) reveal.configure({ autoSlide: Math.round(look.auto * 1000) });
}
