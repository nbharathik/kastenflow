// The two directions of a terminal, each told to the app in good time: what
// was drawn (so the reader can go on), and what was typed, in its order.

/** Said at the latest after so many bytes… */
export const ACK_BYTES = 64 * 1024;
/** …or after this long: about a frame, by a timer, as a hidden window draws none. */
export const ACK_MS = 16;

/** Gathers what was drawn and says it in one go. `send` answers whether it could. */
export class Acks {
  private bytes = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly send: (bytes: number) => boolean) {}

  add(bytes: number): void {
    this.bytes += bytes;
    if (this.bytes >= ACK_BYTES) this.flush();
    else this.timer ??= setTimeout(this.flush, ACK_MS);
  }

  readonly flush = (): void => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // The terminal has no id yet: what is counted is said once it has one.
    if (this.bytes > 0 && this.send(this.bytes)) this.bytes = 0;
  };

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.bytes = 0;
  }
}

/** Sends what is typed at once, and one after the other: what comes while one is on its way goes together after it. */
export class Typed {
  private waiting = "";
  private sending = false;

  constructor(private readonly send: (data: string) => Promise<void> | null) {}

  add(data: string): void {
    this.waiting += data;
    void this.next();
  }

  async next(): Promise<void> {
    while (!this.sending && this.waiting) {
      const sent = this.send(this.waiting);
      if (!sent) return;
      this.waiting = "";
      this.sending = true;
      try {
        await sent;
      } catch {
        // It ended meanwhile; its end is told on its own.
      }
      this.sending = false;
    }
  }
}
