// The popup of a highlight on a page kept from the web, where the page draws
// it: at the words, which it follows as the page scrolls, or at the row of one
// whose words are not on the page any more. It is the PDF reader's popup, and
// loads when the first one is opened.

import { lazy, Suspense, useCallback, useEffect, useRef, type RefObject } from "react";

import type { Box } from "../../ui/stay-inside";
import type { HighlightsModel, OpenedHighlight } from "./use-text-highlights";

const HighlightPop = lazy(() => import("../sources/reader/HighlightPop").then((m) => ({ default: m.HighlightPop })));

/** The lines of a highlight in the page. A highlight over bold words or several blocks is several elements. */
function linesOf(page: HTMLElement, id: string): DOMRect[] {
  const parts = [...page.querySelectorAll<HTMLElement>(`[data-highlight="${CSS.escape(id)}"]`)];
  return parts.flatMap((el) => {
    const lines = [...(el.getClientRects?.() ?? [])];
    return lines.length > 0 ? lines : [el.getBoundingClientRect()];
  });
}

/** Which line the pointer was on, and how far along it. */
function placeIn(lines: readonly DOMRect[], at: { x: number; y: number }): { line: number; along: number } {
  const off = (r: DOMRect) => Math.max(r.left - at.x, at.x - r.right, 0) + Math.max(r.top - at.y, at.y - r.bottom, 0);
  let line = 0;
  lines.forEach((r, i) => {
    if (off(r) < off(lines[line]!)) line = i;
  });
  return { line, along: at.x - (lines[line]?.left ?? 0) };
}

export function HighlightPopHost({ model, page }: { model: HighlightsModel; page: RefObject<HTMLElement | null> }) {
  const { opened, placed } = model;
  // The one shown last, with its id: one made a moment ago gets another as it is saved.
  const highlight = opened && placed?.find((p) => p.highlight.id === opened.id)?.highlight;
  const spot = useRef<{ of: OpenedHighlight; line: number; along: number } | null>(null);

  const anchor = useCallback((): Box | null => {
    if (!opened || !page.current) return null;
    if (opened.row) return opened.row.isConnected ? opened.row.getBoundingClientRect() : null;
    const lines = linesOf(page.current, opened.id);
    if (lines.length === 0) return null;
    if (opened.at && spot.current?.of !== opened) spot.current = { of: opened, ...placeIn(lines, opened.at) };
    const known = opened.at ? spot.current : null;
    const line = lines[Math.min(known?.line ?? lines.length - 1, lines.length - 1)]!;
    return known ? { left: line.left + Math.min(known.along, line.width), top: line.top, width: 0, height: line.height } : { left: line.left, top: line.top, width: line.width, height: line.height };
  }, [opened, page]);

  // Removed elsewhere while it was open: it does not open by itself when an undo brings it back.
  const gone = opened !== null && placed !== null && !highlight;
  const { close } = model;
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  if (!opened || !highlight || !page.current) return null;
  const bounds = opened.row ? page.current : (page.current.querySelector<HTMLElement>(".kasten-page-main") ?? page.current);
  return (
    <Suspense fallback={null}>
      <HighlightPop key={opened.id} target={{ kind: "page", note: model.path, highlight }} anchor={anchor} bounds={bounds} onClose={close} />
    </Suspense>
  );
}
