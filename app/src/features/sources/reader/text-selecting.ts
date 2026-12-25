// Selecting text across a page's lines. The words lie on the page as loose
// spans, and between them there is nothing: as the pointer crosses a gap, a
// browser would take everything to the page's end. So while text is selected,
// a block that holds no words follows the selection's moving end and closes
// off what comes after it, as in pdf.js's own viewer.

const layers = new Map<HTMLElement, HTMLElement>();
let pointerDown = false;
let last: Range | null = null;
let stop: (() => void) | null = null;
/** The place in the text where the pointer went down. */
let pressed: { node: Text; offset: number } | null = null;

function placeAt(event: PointerEvent): typeof pressed {
  if (event.button !== 0 || !(event.target instanceof Element) || !event.target.closest(".textLayer")) return null;
  const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  if (caret) return caret.offsetNode instanceof Text ? { node: caret.offsetNode, offset: caret.offset } : null;
  // Older web views have only this one.
  const range = (document as { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(event.clientX, event.clientY);
  return range?.startContainer instanceof Text ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** At some places in scaled text Chromium loses where a drag began: the selection goes along with the pointer, empty. Its start is put
 * back; true when it was. */
function keepStart(): boolean {
  const selection = document.getSelection();
  if (!pressed?.node.isConnected || !selection?.isCollapsed || !(selection.focusNode instanceof Text)) return false;
  const { focusNode, focusOffset } = selection;
  if (!focusNode.parentElement?.closest(".textLayer") || (focusNode === pressed.node && Math.abs(focusOffset - pressed.offset) < 2)) return false;
  selection.setBaseAndExtent(pressed.node, pressed.offset, focusNode, focusOffset);
  return true;
}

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
  const down = (event: PointerEvent) => {
    pointerDown = true;
    pressed = event.shiftKey ? null : placeAt(event);
  };
  const up = () => {
    keepStart();
    pressed = null;
    pointerDown = false;
    restAll();
  };
  const key = () => {
    if (!pointerDown) restAll();
  };
  const changed = () => {
    // Only a pointer needs it: a selection moved by keys goes from word to word.
    if (pointerDown && !keepStart()) follow();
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
