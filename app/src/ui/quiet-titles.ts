// A window without the app's tooltips (the presenter's): there the browser
// shows a control's `title`, in a box of its own. It gets to see only those
// that say something (tip.ts), so nothing pops up over a button whose words
// can be read. The title is away for as long as the pointer is on it.

import { tipOf } from "./tip";

export function quietTitles(doc: Document = document): () => void {
  let held: { el: HTMLElement; title: string } | null = null;
  const release = () => {
    // The control keeps a title it was given meanwhile.
    if (held && !held.el.hasAttribute("title")) held.el.setAttribute("title", held.title);
    held = null;
  };
  const over = (event: Event) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>("[title]") : null;
    if (held && !(event.target instanceof Node && held.el.contains(event.target))) release();
    // A frame's title is its name for screen readers.
    if (!el || el.matches("iframe")) return;
    const title = el.getAttribute("title")!;
    if (tipOf(el, title)) return;
    held = { el, title };
    el.removeAttribute("title");
  };
  doc.addEventListener("pointerover", over);
  doc.documentElement.addEventListener("pointerleave", release);
  return () => {
    release();
    doc.removeEventListener("pointerover", over);
    doc.documentElement.removeEventListener("pointerleave", release);
  };
}
