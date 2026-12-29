// A slide's evidence, typed in as lines: a list has its bullets, a picture is a picture, a table and code stand as they are. Enter makes a line,
// Tab moves it deeper, Backspace at its start takes it back.

import { type KeyboardEvent, useLayoutEffect, useRef } from "react";

import { fileUrl } from "../../../../lib/vault/file-url";
import { IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { escaped, runsOf, textOf } from "./inline";
import { Line, lengthOf, placeCaret } from "./Line";
import { evidenceFromText, isMediaBlock } from "./model";
import { type Caret, type Changed, type Piece, addLine, indentLine, isLine, joinLine, numbersOf, pastedLines, pieceOf, putLines, removeLine, withText } from "./words";

interface WordsEditorProps {
  blocks: readonly string[];
  /** What the lines are, for their names: "Evidence of slide 2". */
  label: string;
  placeholder: string;
  /** What a first line is: a bullet, or plain words (the notes). */
  first?: "item" | "words";
  /** `typed` is the line that was typed in, or null for a change of the lines themselves. */
  onChange(blocks: string[], typed: number | null): void;
  /** The line the caret is in, which a split starts the next slide with. */
  onAt?(line: number): void;
  /** ↑ on the first line. */
  onAbove?(): boolean;
}

const plain = (markdown: string): string => textOf(runsOf(markdown));

function Still({ piece, block }: { piece: Piece; block: string }) {
  if (piece.kind === "picture") {
    const url = fileUrl(piece.src);
    return url ? (
      <img src={url} alt={piece.alt} className="sb-image" draggable={false} />
    ) : (
      <span className="flex items-center gap-2 text-12 text-muted">
        <Icon name="image" className="size-4" />
        <span className="truncate">{piece.alt || piece.src.split("/").at(-1)}</span>
      </span>
    );
  }
  if (piece.kind === "table") {
    const [head = [], ...rows] = piece.rows;
    return (
      <table className="sb-table">
        <thead>
          <tr>
            {head.map((cell, i) => (
              <th key={i}>{plain(cell)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td key={i}>{plain(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return <pre className="sb-code">{piece.kind === "code" ? piece.code : piece.kind === "math" ? piece.latex : block}</pre>;
}

/** What a piece that is not typed in is called. */
const NAMES: Readonly<Record<string, string>> = { picture: "Picture", table: "Table", code: "Code", math: "Formula" };

export function WordsEditor({ blocks, label, placeholder, first = "item", onChange, onAt, onAbove }: WordsEditorProps) {
  const root = useRef<HTMLUListElement>(null);
  /** Where the caret goes once the lines are drawn again. */
  const next = useRef<Caret | null>(null);
  const pieces = blocks.map(pieceOf);
  const numbers = numbersOf(pieces);

  const goTo = ({ line, at }: Caret): boolean => {
    const target = root.current?.children[line]?.querySelector<HTMLElement>("[data-piece]");
    if (!target) return false;
    if (target.isContentEditable || target.getAttribute("role") === "textbox") placeCaret(target, at);
    else target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: "nearest" });
    return true;
  };
  useLayoutEffect(() => {
    const caret = next.current;
    next.current = null;
    if (caret) goTo(caret);
  });

  const put = ({ blocks: after, caret }: Changed): true => {
    next.current = caret;
    onChange(after, null);
    return true;
  };
  const leave = (line: number, by: -1 | 1): boolean => (line + by < 0 ? (onAbove?.() ?? false) : goTo({ line: line + by, at: by < 0 ? Number.MAX_SAFE_INTEGER : 0 }));

  const pasted = (line: number, text: string, before: string, after: string): boolean => {
    const read = evidenceFromText(text);
    if (read.some(isMediaBlock)) {
      const kept = withText(blocks[line] ?? "", before + after);
      const from = before + after === "" ? [] : [kept];
      return put({ blocks: [...blocks.slice(0, line), ...from, ...read, ...blocks.slice(line + 1)], caret: { line: line + from.length + read.length - 1, at: Number.MAX_SAFE_INTEGER } });
    }
    const lines = pastedLines(text).map(escaped);
    if (lines.length < 2) return false;
    const last = lines.at(-1) as string;
    const all = [before + lines[0], ...lines.slice(1, -1), last + after];
    return put({ blocks: putLines(blocks, line, all), caret: { line: line + all.length - 1, at: lengthOf(last) } });
  };

  const still = (event: KeyboardEvent, line: number) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    let taken = true;
    if (event.key === "Enter") put(addLine(blocks, line));
    else if (event.key === "Delete" || event.key === "Backspace") put(removeLine(blocks, line));
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") taken = leave(line, event.key === "ArrowUp" ? -1 : 1);
    else taken = false;
    if (taken) event.preventDefault();
  };

  if (blocks.length === 0) {
    return (
      <button type="button" className="sb-empty" onClick={() => put(first === "item" ? addLine(blocks, -1) : { blocks: [""], caret: { line: 0, at: 0 } })}>
        {placeholder}
      </button>
    );
  }
  return (
    <ul ref={root} aria-label={label} className="sb-lines">
      {pieces.map((piece, line) => {
        const block = blocks[line] as string;
        const name = `${label}, line ${line + 1}`;
        if (!isLine(piece)) {
          return (
            <li key={line} className="sb-still">
              <div tabIndex={0} role="group" data-piece="" aria-label={`${NAMES[piece.kind]}${piece.kind === "picture" && piece.alt ? `: ${piece.alt}` : ""}`} className="sb-piece" onFocus={() => onAt?.(line)} onKeyDown={(event) => still(event, line)}>
                <Still piece={piece} block={block} />
              </div>
              <IconButton icon="close" size="sm" label={`Take the ${(NAMES[piece.kind] ?? "").toLowerCase()} off this slide`} onClick={() => put(removeLine(blocks, line))} />
            </li>
          );
        }
        const item = piece.kind === "item" ? piece : null;
        return (
          <li key={line} style={item ? { paddingLeft: `calc(${item.depth} * var(--space-4))` } : undefined} onFocus={() => onAt?.(line)}>
            {item && (
              <span className="sb-bullet" aria-hidden="true">
                {item.task ? <span className="sb-task" data-done={item.task === "done" || undefined} /> : item.ordered ? `${numbers[line]}.` : "•"}
              </span>
            )}
            <span className="min-w-0 flex-1" data-line="">
              <Line
                value={piece.text}
                label={name}
                placeholder={item ? "A short line" : placeholder}
                onChange={(text) => onChange(putLines(blocks, line, [text]), line)}
                onEnter={(before, after) => {
                  // Enter on an empty line of a list goes a level back, as in a page; there is nothing after an empty line at the edge.
                  if (before === "" && after === "") {
                    const back = indentLine(blocks, line, -1);
                    if (back) put({ blocks: back, caret: { line, at: 0 } });
                    return;
                  }
                  put({ blocks: putLines(blocks, line, [before, after]), caret: { line: line + 1, at: 0 } });
                }}
                onBack={() => {
                  const joined = joinLine(blocks, line, lengthOf);
                  return joined !== null && put(joined);
                }}
                onTab={(back) => {
                  const moved = indentLine(blocks, line, back ? -1 : 1);
                  if (!moved) return false;
                  onChange(moved, null);
                  return true;
                }}
                onLeave={(by) => leave(line, by)}
                onPasteLines={(text, before, after) => pasted(line, text, before, after)}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
