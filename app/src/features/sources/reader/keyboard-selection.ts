// Selecting text in a PDF without a pointer. V starts at the first word in
// view, at the highlight the keys are on or after the last one made; the arrows go from word to word
// and line to line, with Shift the selection grows, and the colours' keys
// highlight it. The page's words lie loose on it, which a browser's own steps
// by word do not get across, so the steps are taken here, in reading order.

interface Word {
  node: Text;
  start: number;
  end: number;
}

/** The words of the pages drawn, in reading order. */
function wordsOf(sheet: HTMLElement): Word[] {
  const words: Word[] = [];
  for (const layer of sheet.querySelectorAll(".textLayer")) {
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null)
      for (const found of node.data.matchAll(/\S+/g)) words.push({ node, start: found.index, end: found.index + found[0].length });
  }
  return words;
}

function boxOf({ node, start, end }: Word): DOMRect {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return range.getBoundingClientRect();
}

const middle = (box: DOMRect) => (box.left + box.right) / 2;
/** Whether two words stand on one line. */
const level = (a: DOMRect, b: DOMRect) => Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 0.5 * Math.max(a.height, b.height);

/** Selects from one word to another, whichever comes first; the second is the end that moves. */
function select(words: readonly Word[], from: number, to: number): void {
  const [a, b] = [words[from]!, words[to]!];
  const selection = window.getSelection();
  if (to >= from) selection?.setBaseAndExtent(a.node, a.start, b.node, b.end);
  else selection?.setBaseAndExtent(a.node, a.end, b.node, b.start);
}

/** Selects the word at a point of the window; without `left`, or with none there, the first word at or below it. False when there is no text. */
export function startSelecting(sheet: HTMLElement, at: { top: number; left?: number }): boolean {
  const words = wordsOf(sheet);
  const { left } = at;
  let best = -1;
  let box: DOMRect | null = null;
  // The piece of text on the point's own line and in its own column.
  let there = -1;
  let nearest = Infinity;
  let seen: Text | null = null;
  for (const [i, word] of words.entries()) {
    // Of each piece of text the first word stands for it.
    if (word.node === seen) continue;
    seen = word.node;
    const here = word.node.parentElement!.getBoundingClientRect();
    if (here.bottom <= at.top + 2) continue;
    if (left !== undefined && Math.abs(here.top - at.top) < here.height / 2 && here.right > left + 1 && here.left < nearest) [there, nearest] = [i, here.left];
    if (!box || (level(here, box) ? here.left < box.left : here.top < box.top)) [best, box] = [i, here];
  }
  if (best < 0) return false;
  if (there >= 0) best = there;
  const line = boxOf(words[best]!);
  while (left !== undefined && best + 1 < words.length && boxOf(words[best]!).right <= left + 1 && level(boxOf(words[best + 1]!), line)) best++;
  select(words, best, best);
  return true;
}

/** The word on the next line, or the one before, nearest above or below word `at`. */
function onNextLine(words: readonly Word[], at: number, by: 1 | -1): number {
  const from = boxOf(words[at]!);
  let i = at + by;
  while (words[i] && level(boxOf(words[i]!), from)) i += by;
  if (!words[i]) return at;
  const line = boxOf(words[i]!);
  let best = i;
  for (let next = i; words[next]; next += by) {
    const box = boxOf(words[next]!);
    if (!level(box, line)) break;
    if (Math.abs(middle(box) - middle(from)) < Math.abs(middle(boxOf(words[best]!)) - middle(from))) best = next;
  }
  return best;
}

/** Moves or grows the selection for an arrow key; false for any other key, and when nothing on the pages is selected. */
export function moveSelection(sheet: HTMLElement, key: string, grow: boolean): boolean {
  const selection = window.getSelection();
  if (!/^Arrow(Left|Right|Up|Down)$/.test(key) || !selection?.anchorNode || !selection.focusNode) return false;
  const words = wordsOf(sheet);
  const range = selection.getRangeAt(0);
  const forward = selection.focusNode === range.endContainer && selection.focusOffset === range.endOffset;
  // The words at both ends, also where a pointer stopped inside one.
  let first = -1;
  let last = -1;
  for (const [i, { node, start, end }] of words.entries()) {
    if (range.comparePoint(node, end) < 0 || (node === range.startContainer && end <= range.startOffset)) continue;
    if (range.comparePoint(node, start) > 0 || (node === range.endContainer && start >= range.endOffset)) break;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return false;
  const [anchor, focus] = forward ? [first, last] : [last, first];
  const by = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  const next = key === "ArrowUp" || key === "ArrowDown" ? onNextLine(words, focus, by) : Math.min(Math.max(0, focus + by), words.length - 1);
  select(words, grow ? anchor : next, next);
  return true;
}

/** Scrolls as little as shows the selection's moving end. */
export function showSelection(scroller: HTMLElement): void {
  const el = window.getSelection()?.focusNode?.parentElement;
  if (!el) return;
  const box = el.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  if (box.height === 0) return;
  if (box.top < view.top + 40) scroller.scrollTop += box.top - view.top - 80;
  else if (box.bottom > view.bottom - 90) scroller.scrollTop += box.bottom - view.bottom + 140;
}
