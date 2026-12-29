// A sticky: loose text on the board, in one of the board colours.
// Double-click or Enter writes in it; there Tab grows a mind-map child, and
// Ctrl+Enter goes on with the next sticky.

import { memo } from "react";

import { tint } from "../colors";
import { useBoard, useBoardState } from "../context";
import { addNext, leaveSticky, writeIn } from "../state/by-keys";
import { putText } from "../state/gestures";
import { addChild } from "../state/making";
import { StickyEditor } from "./editors";
import { Resizer, SideHandles, sameNode, type BoardNodeProps } from "./parts";
import { StaleMark, useStale } from "./StaleMark";
import { StickyText } from "./sticky-text";
import { UnsavedMark } from "./UnsavedMark";

export const StickyNode = memo(function StickyNode({ id, data, selected }: BoardNodeProps) {
  const board = useBoard();
  const node = data.node;
  const editing = useBoardState((s) => s.editing === id);
  const stale = useStale(id);
  return (
    <div className={`kasten-node kasten-sticky${node.color ? " is-tinted" : ""}${stale ? " is-stale" : ""}`} style={tint(node.color)}>
      <SideHandles id={id} />
      {selected && <Resizer id={id} minWidth={100} minHeight={48} />}
      {editing ? (
        <StickyEditor text={node.text ?? ""} onDone={(text) => leaveSticky(board, id, text)} onPut={(text) => putText(board, id, text)} onTab={() => void writeIn(board, () => addChild(board, id))} onNext={() => void writeIn(board, () => addNext(board, id))} />
      ) : (
        <StickyText text={node.text ?? ""} />
      )}
      {!editing && <UnsavedMark id={id} />}
      {stale && !editing && <StaleMark id={id} />}
    </div>
  );
}, sameNode);
