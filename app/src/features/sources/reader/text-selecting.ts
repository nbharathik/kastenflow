// Selecting text across a page's lines. The words lie on the page as loose
// spans, and between them there is nothing: as the pointer crosses a gap, a
// browser would take everything to the page's end. So while text is selected,
// a block that holds no words follows the selection's moving end and closes
// off what comes after it, as in pdf.js's own viewer.

const layers = new Map<HTMLElement, HTMLElement>();
let pointerDown = false;
let last: Range | null = null;
let stop: (() => void) | null = null;

function rest(layer: HTMLElement, end: HTMLElement): void {
  layer.append(end);
  end.style.width = "";
  end.style.height = "";
  end.style.userSelect = "";
  layer.classList.remove("selecting");
}

const restAll = () => layers.forEach((end, layer) => rest(layer, end));

function follow(): void {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    last = null;
    return restAll();
  }
  const range = selection.getRangeAt(0);
  for (const [layer, end] of layers) {
    if (range.intersectsNode(layer)) layer.classList.add("selecting");
    else rest(layer, end);
  }
  // Which end is moving: the other one stands where it stood.
  const movesStart = last !== null && (range.compareBoundaryPoints(Range.END_TO_END, last) === 0 || range.compareBoundaryPoints(Range.START_TO_END, last) === 0);
  let at: Node | null = movesStart ? range.startContainer : range.endContainer;
  if (at.nodeType === Node.TEXT_NODE) at = at.parentNode;
  if (!movesStart && range.endOffset === 0) {
    // At the very start of a line the last thing selected is the line before.
    do {
      while (at && !at.previousSibling) at = at.parentNode;
      at = at?.previousSibling ?? null;
    } while (at && !at.childNodes.length);
  }
  const layer = at?.parentElement?.closest<HTMLElement>(".textLayer");
  const end = layer && layers.get(layer);
  if (layer && end && at !== end) {
    end.style.width = layer.style.width;
    end.style.height = layer.style.height;
    end.style.userSelect = "text";
    at!.parentElement!.insertBefore(end, movesStart ? at : at!.nextSibling);
  }
  last = range.cloneRange();
}

function listen(): () => void {
  const down = () => void (pointerDown = true);
  const up = () => {
    pointerDown = false;
    restAll();
  };
  const key = () => {
    if (!pointerDown) restAll();
  };
  const changed = () => {
    // Only a pointer needs it: a selection moved by keys goes from word to word.
    if (pointerDown) follow();
  };
  document.addEventListener("pointerdown", down, true);
  document.addEventListener("pointerup", up, true);
  window.addEventListener("blur", up);
  document.addEventListener("keyup", key);
  document.addEventListener("selectionchange", changed);
  return () => {
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("pointerup", up, true);
    window.removeEventListener("blur", up);
    document.removeEventListener("keyup", key);
    document.removeEventListener("selectionchange", changed);
  };
}

/** Has selections in a page's text layer keep to what the pointer went over; the answer ends it. */
export function steadySelection(layer: HTMLElement): () => void {
  const end = document.createElement("div");
  end.className = "endOfContent";
  layer.append(end);
  layers.set(layer, end);
  stop ??= listen();
  return () => {
    layers.delete(layer);
    end.remove();
    if (layers.size === 0) {
      stop?.();
      stop = null;
      last = null;
    }
  };
}
