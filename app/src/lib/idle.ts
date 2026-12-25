// Work for when nothing else is to do: after the page is drawn and the keys
// are answered, or after `timeout` at the latest.

/** Runs `run` when the window is at rest. Returns what takes it back. */
export function whenIdle(run: () => void, timeout = 2000): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => run(), { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 50);
  return () => clearTimeout(id);
}
