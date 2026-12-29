// How much room a drawn formula takes. On a slide it may stand out of its box; a picture would cut it there.

/** How long the fonts of a formula may take, in milliseconds. */
const PATIENCE = 5_000;

/** The size of the formula in `html`, laid out once in the window, out of sight; null where the browser lays nothing out. */
export async function formulaSize(html: string): Promise<{ w: number; h: number } | null> {
  if (typeof document === "undefined") return null;
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.inert = true;
  root.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;z-index:-1";
  root.innerHTML = html;
  document.body.append(root);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Asking for a size starts the loading of the fonts it needs.
    root.getBoundingClientRect();
    await Promise.race([Promise.resolve(document.fonts?.ready), new Promise<void>((done) => (timer = setTimeout(done, PATIENCE)))]);
    clearTimeout(timer);
    const boxes = Array.from(root.querySelectorAll(":is(.katex-base, .base)"), (part) => part.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
    if (boxes.length === 0) return null;
    const side = (of: (box: DOMRect) => number): number[] => boxes.map(of);
    return { w: Math.max(...side((b) => b.right)) - Math.min(...side((b) => b.left)), h: Math.max(...side((b) => b.bottom)) - Math.min(...side((b) => b.top)) };
  } finally {
    root.remove();
  }
}
