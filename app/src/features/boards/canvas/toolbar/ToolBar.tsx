// The board's tools: a slim strip on its left edge. The few that most boards
// are made with say their name: select, a card, a sticky, a shape, a
// connector, a section. The rest (the pen, the hand, a link, a note, a board)
// is under "More", and each has its key. The pen's widths, colour and eraser
// show beside the strip only while it is the tool. The strip rests quietly
// until the pointer comes to it (unless the setting keeps it at full strength).

import { useRef, useState, type ReactNode } from "react";

import type { ShapeKind } from "../../../../lib/vault/types";
import { useBoardPrefs } from "../../board-prefs";
import { useBoard, useBoardState } from "../context";
import { centredAt, type Point } from "../model/placement";
import { SHAPES, outlinePath } from "../nodes/outlines";
import { EXPANDED } from "../state/gestures";
import { addSection, addSticky, newCard } from "../state/making";
import { PEN_SIZES, setPen } from "../state/pen";
import { setTool, shapeOfTool, type Tool } from "../state/tools";
import { AddMenu } from "./AddMenu";
import { ColorDot } from "./ColorDot";
import { backToButton, closeOnEscape, focusBoard, focusFirst, moveAlong } from "./dismiss";
import { ERASER, Glyph, SELECT, ToolIcon } from "./icons";

function ShapeGlyph({ kind }: { kind: ShapeKind }) {
  const wide = kind !== "ellipse" && kind !== "diamond" && kind !== "triangle";
  const [w, h] = wide ? [20, 13] : [17, 15];
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden="true">
      <path transform={`translate(${(24 - w) / 2} ${(24 - h) / 2})`} d={outlinePath(kind, w, h, 1)} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

interface ToolButtonProps {
  /** The word under the icon. */
  word?: string;
  label: string;
  keys?: string;
  pressed?: boolean;
  expanded?: boolean;
  /** Left out of a very short board (a board inside a page); its key still works. */
  minor?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ToolButton({ word, label, keys, pressed, expanded, minor, onClick, children }: ToolButtonProps) {
  return (
    <button type="button" className={word ? "kasten-tool has-word" : "kasten-tool"} aria-label={label} aria-pressed={pressed} aria-expanded={expanded} data-minor={minor || undefined} title={keys ? `${label} (${keys})` : label} onClick={onClick}>
      {children}
      {word && (
        <span className="kasten-tool-word" aria-hidden="true">
          {word}
        </span>
      )}
    </button>
  );
}

export function ToolBar({ centre }: { centre: () => Point }) {
  const board = useBoard();
  const tool = useBoardState((s) => s.tool);
  const pen = useBoardState((s) => s.pen);
  const solid = useBoardPrefs((s) => s.alwaysToolbar);
  const [shapes, setShapes] = useState(false);
  const [lastShape, setLastShape] = useState<ShapeKind>("rect");
  const root = useRef<HTMLDivElement>(null);
  const shape = shapeOfTool(tool);
  const inking = tool === "draw" || tool === "erase";
  const pick = (next: Tool) => {
    setShapes(false);
    setTool(board, next);
  };
  /** A width is for the pen: choosing one while erasing goes back to it. */
  const widen = (size: number) => {
    setPen(board, { size });
    if (tool !== "draw") pick("draw");
  };
  return (
    <div className="kasten-chrome kasten-tools" role="toolbar" aria-label="Tools" aria-orientation="vertical" data-solid={solid || undefined} onKeyDown={closeOnEscape(shapes, () => backToButton(root.current, () => setShapes(false)))} ref={root}>
      <ToolButton word="Select" label="Select" keys="V" pressed={tool === "select"} onClick={() => pick("select")}>
        <Glyph d={SELECT} />
      </ToolButton>
      <span className="kasten-tools-sep" />
      <ToolButton word="Card" label="Card" keys="C" onClick={() => void newCard(board, centredAt(centre(), EXPANDED))}>
        <ToolIcon name="card" />
      </ToolButton>
      <ToolButton word="Sticky" label="Sticky" keys="S" onClick={() => void addSticky(board, centre())}>
        <ToolIcon name="sticky" />
      </ToolButton>
      <span className="relative inline-flex">
        <ToolButton
          word="Shape"
          label="Shapes"
          keys="R rectangle, O ellipse"
          pressed={Boolean(shape)}
          expanded={shapes}
          onClick={() => (shape ? setShapes((open) => !open) : (setTool(board, `shape:${lastShape}`), setShapes(true)))}
        >
          <ShapeGlyph kind={shape ?? lastShape} />
        </ToolButton>
        {shapes && (
          <div ref={focusFirst} className="kasten-pop kasten-beside kasten-shapes" role="group" aria-label="Shapes" onKeyDown={moveAlong}>
            {SHAPES.map(({ kind, name }) => (
              <button
                key={kind}
                type="button"
                className="kasten-tool"
                aria-pressed={shape === kind}
                aria-label={name}
                title={name}
                onClick={() => {
                  focusBoard(root.current);
                  setLastShape(kind);
                  pick(`shape:${kind}`);
                }}
              >
                <ShapeGlyph kind={kind} />
              </button>
            ))}
          </div>
        )}
      </span>
      <ToolButton word="Connect" label="Connector" keys="L" minor pressed={tool === "connect"} onClick={() => pick(tool === "connect" ? "select" : "connect")}>
        <ToolIcon name="arrow-up-right" />
      </ToolButton>
      <ToolButton word="Section" label="Section" minor onClick={() => void addSection(board, centre())}>
        <ToolIcon name="section" />
      </ToolButton>
      <span className="kasten-tools-sep" />
      <span className="relative inline-flex">
        <AddMenu centre={centre} tool={tool} onTool={pick} />
        {inking && (
          <div className="kasten-pop kasten-beside kasten-pen" role="group" aria-label="Pen" onKeyDown={moveAlong}>
            {PEN_SIZES.map((size) => (
              <button key={size} type="button" className="kasten-tool" aria-pressed={tool === "draw" && pen.size === size} aria-label={`Width ${size}`} title={`Width ${size}`} onClick={() => widen(size)}>
                <span className="kasten-pen-dot" style={{ width: size + 2, height: size + 2 }} />
              </button>
            ))}
            <ColorDot label="Pen colour" value={pen.color} placement="below" onPick={(color) => setPen(board, { color })} />
            <span className="kasten-tools-sep" />
            <ToolButton label="Eraser" keys="X" pressed={tool === "erase"} onClick={() => pick(tool === "erase" ? "draw" : "erase")}>
              <Glyph d={ERASER} />
            </ToolButton>
          </div>
        )}
      </span>
    </div>
  );
}
