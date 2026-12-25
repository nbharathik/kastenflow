// Work that no one waits for, done while the window has nothing else to do.

/** Resolves when the window is idle, at the latest after `within` milliseconds. */
export function idle(within = 1500): Promise<void> {
  return new Promise((done) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => done(), { timeout: within });
    // Safari's engine has no such call.
    else setTimeout(done, 50);
  });
}
