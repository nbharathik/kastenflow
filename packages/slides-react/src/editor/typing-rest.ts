// When words being typed are written: once the typing rests, and now and then
// while somebody types on without a pause. The app can end at any moment, and
// until they are written the words are on the screen alone.

/** How long somebody can type on before the words are written all the same, in milliseconds. */
export const TYPE_ON = 2_000;

export class TypingRest {
  private since: number | null = null;

  /** Something was typed: how long to wait before it is written, `pause` at most. */
  wait(pause: number): number {
    const now = performance.now();
    this.since ??= now;
    return Math.max(0, Math.min(pause, this.since + TYPE_ON - now));
  }

  /** The words were written, or they are to rest again first. */
  over(): void {
    this.since = null;
  }
}
