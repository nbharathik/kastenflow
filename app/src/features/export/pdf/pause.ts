// Long work in small steps, so that the window stays alive meanwhile.

/** How long a step may hold the window, in milliseconds. */
const STEP = 16;

/** Lets the window do its own work once. A message comes back at once even in a hidden window, where a timer waits for a second. */
const breath = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

export class Pace {
  private since = performance.now();

  constructor(private readonly signal?: AbortSignal) {}

  /** Called between two things to do: lets go of the window when it was held long enough, and stops when the person cancelled. */
  async step(): Promise<void> {
    this.signal?.throwIfAborted();
    if (performance.now() - this.since < STEP) return;
    await breath();
    this.since = performance.now();
    this.signal?.throwIfAborted();
  }
}
