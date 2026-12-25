/** Resolves once the next frame is painted, so what a drag moved shows in its
 * new place before the write starts, however quick or slow the vault. A hidden
 * window paints no frames; the timer lets the write go anyway. */
export const afterPaint = () =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 100);
    if (typeof requestAnimationFrame === "function")
      requestAnimationFrame(() =>
        setTimeout(() => {
          clearTimeout(timer);
          resolve();
        }, 0),
      );
  });
