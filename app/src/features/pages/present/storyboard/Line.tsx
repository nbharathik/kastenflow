// One line of words, typed in as words: bold is bold and a link is a link, and Markdown goes in and comes out. The words live in the page while
// they are typed (React does not draw them again), and what was not changed comes back exactly as it was written.

import { type ClipboardEvent, type KeyboardEvent, useLayoutEffect, useRef } from "react";

import { type Run, cutRuns, markdownOf, runsOf, sameRuns, textOf, tidied } from "./inline";

const TAGS: Readonly<Record<string, Partial<Run>>> = { B: { bold: true }, STRONG: { bold: true }, I: { italic: true }, EM: { italic: true }, S: { strike: true }, STRIKE: { strike: true }, DEL: { strike: true }, CODE: { code: true } };

/** The runs a line shows now. */
export function runsIn(root: Node): Run[] {
  const out: Run[] = [];
  const walk = (node: Node, marks: Partial<Run>) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) out.push({ ...marks, text: (child.textContent ?? "").replaceAll("\u00a0", " ") });
      else if (child instanceof HTMLElement) walk(child, { ...marks, ...TAGS[child.tagName], ...(child.dataset.link !== undefined ? { link: child.dataset.link } : {}) });
    }
  };
  walk(root, {});
  return tidied(out);
}

/** Puts the runs in a line. A link is drawn as one but leads nowhere here: a click in it places the caret. */
function show(root: HTMLElement, runs: readonly Run[]): void {
  root.replaceChildren(
    ...runs.map((run) => {
      let node: Node = document.createTextNode(run.text);
      const wrap = (tag: string, link?: string) => {
        const element = document.createElement(tag);
        if (link !== undefined) element.dataset.link = link;
        element.append(node);
        node = element;
      };
      if (run.code) wrap("code");
      if (run.strike) wrap("s");
      if (run.italic) wrap("em");
      if (run.bold) wrap("strong");
      if (run.link !== undefined) wrap("span", run.link);
      return node;
    }),
  );
}

/** How far into the line's words the caret is; the end when it is not in it. */
export function caretIn(root: HTMLElement): number {
  const selection = document.getSelection();
  if (!selection?.focusNode || !root.contains(selection.focusNode)) return (root.textContent ?? "").length;
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(selection.focusNode, selection.focusOffset);
  return range.toString().length;
}

/** Puts the caret `at` characters into the line. */
export function placeCaret(root: HTMLElement, at: number): void {
  root.focus({ preventScroll: true });
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = at;
  let last: Node | null = null;
  while (texts.nextNode()) {
    last = texts.currentNode;
    const { length } = last.textContent ?? "";
    if (left <= length) break;
    left -= length;
  }
  document.getSelection()?.collapse(last ?? root, last ? Math.min(left, (last.textContent ?? "").length) : 0);
}

export interface LineProps {
  /** Its words, as Markdown. */
  value: string;
  label: string;
  placeholder?: string;
  className?: string;
  onChange(markdown: string): void;
  /** Enter: the words before the caret and after it, as Markdown. */
  onEnter?(before: string, after: string): void;
  /** Backspace with the caret at the start. True when that did something. */
  onBack?(): boolean;
  /** Tab, or Shift+Tab. True when that did something; otherwise the focus goes on. */
  onTab?(back: boolean): boolean;
  /** ↑ on the first line of its words, ↓ on the last. */
  onLeave?(by: -1 | 1): boolean;
  /** Text pasted that is more than one line, with the words before and after the caret. True when it was taken. */
  onPasteLines?(text: string, before: string, after: string): boolean;
}

/** Whether the caret is on the first (or last) row of a line that is wrapped. */
function atEdge(root: HTMLElement, by: -1 | 1): boolean {
  const range = document.getSelection()?.rangeCount ? document.getSelection()?.getRangeAt(0) : undefined;
  const caret = range?.getClientRects?.()[0];
  // An empty line, or a window that lays nothing out: there is one row.
  if (!caret) return true;
  const box = root.getBoundingClientRect();
  return by < 0 ? caret.top - box.top < caret.height : box.bottom - caret.bottom < caret.height;
}

export function Line({ value, label, placeholder, className = "", onChange, onEnter, onBack, onTab, onLeave, onPasteLines }: LineProps) {
  const box = useRef<HTMLDivElement>(null);
  /** What the line shows, as Markdown, and the words that were put in it: while they are unchanged the Markdown is too. */
  const shown = useRef<{ now: string; from: string; runs: Run[] } | null>(null);

  // Words that came from elsewhere (undo, a merge) replace what is shown; the ones typed here are there already.
  useLayoutEffect(() => {
    const root = box.current;
    if (!root || shown.current?.now === value) return;
    const runs = runsOf(value);
    const caret = document.activeElement === root ? caretIn(root) : null;
    show(root, runs);
    shown.current = { now: value, from: value, runs };
    if (caret !== null) placeCaret(root, caret);
  }, [value]);

  const read = () => {
    const root = box.current;
    const known = shown.current;
    if (!root || !known) return;
    const runs = runsIn(root);
    // The browser leaves a line break behind when the last letter goes, and the placeholder would not show.
    if (runs.length === 0 && root.childNodes.length > 0) root.replaceChildren();
    const markdown = sameRuns(runs, known.runs) ? known.from : markdownOf(runs);
    if (markdown === known.now) return;
    known.now = markdown;
    onChange(markdown);
  };

  /** The words on each side of what is selected. */
  const around = (): [string, string] => {
    const root = box.current as HTMLElement;
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed && root.contains(selection.anchorNode)) selection.deleteFromDocument();
    const [before, after] = cutRuns(runsIn(root), caretIn(root));
    return [markdownOf(before), markdownOf(after)];
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    const root = event.currentTarget;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const collapsed = document.getSelection()?.isCollapsed !== false;
    let taken = false;
    if (event.key === "Enter" && plain) {
      taken = true;
      const [before, after] = around();
      onEnter?.(before, after);
    } else if (event.key === "Backspace" && plain && collapsed && caretIn(root) === 0) taken = onBack?.() ?? false;
    else if (event.key === "Tab" && plain) taken = onTab?.(event.shiftKey) ?? false;
    else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && plain && !event.shiftKey) {
      const by = event.key === "ArrowUp" ? -1 : 1;
      taken = atEdge(root, by) && (onLeave?.(by) ?? false);
    }
    if (taken) event.preventDefault();
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const text = event.clipboardData.getData("text/plain");
    event.preventDefault();
    if (/\n/.test(text.trim()) && onPasteLines) {
      const [before, after] = around();
      if (onPasteLines(text, before, after)) return;
    }
    // The words alone, in the marks of where they land.
    document.execCommand("insertText", false, text.replace(/\s*\n\s*/g, " "));
  };

  return (
    <div
      ref={box}
      role="textbox"
      data-piece=""
      contentEditable
      suppressContentEditableWarning
      aria-label={label}
      data-placeholder={placeholder}
      spellCheck
      className={`sb-line ${className}`}
      onInput={read}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onDrop={(event) => event.preventDefault()}
    />
  );
}

/** How long the words of some Markdown are, in characters as the line shows them. */
export const lengthOf = (markdown: string): number => textOf(runsOf(markdown)).length;
