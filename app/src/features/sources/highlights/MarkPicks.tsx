// The bar for picked highlights. An action with choices opens them as a menu
// over its button.

import { useLayoutEffect, useRef, useState } from "react";

import type { MenuEntry } from "../../../shell/menu-types";
import { PointMenu } from "../../../shell/PointMenu";
import { PickAction, PickBar } from "../../../ui/PickBar";
import type { ListKeys } from "../../../ui/useListKeys";
import { insertEntries } from "./insert-marks";
import { copyMarks, makeCards, removeMarks } from "./mark-actions";
import { colourEntries } from "./mark-menu";
import type { Mark } from "./marks";

/** The choices of the button it stands beside, in the bar. */
function Choices({ label, items, onClose }: { label: string; items: MenuEntry[]; onClose(): void }) {
  const here = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLElement | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    button.current = here.current?.parentElement?.querySelector("button") ?? null;
    const box = button.current?.getBoundingClientRect();
    if (box) setAt({ x: box.left, y: box.top });
  }, []);
  return <span ref={here}>{at && <PointMenu x={at.x} y={at.y} label={label} items={items} anchor={button} onClose={onClose} />}</span>;
}

interface Props {
  marks: readonly Mark[];
  total: number;
  keys: ListKeys;
}

export function MarkPicks({ marks, total, keys }: Props) {
  const [open, setOpen] = useState<"insert" | "colour" | null>(null);
  const close = () => setOpen(null);
  const flip = (which: "insert" | "colour") => setOpen((now) => (now === which ? null : which));
  const bare = marks.filter((m) => !m.card);
  return (
    <PickBar label="Picked highlights" count={marks.length} total={total} onPickAll={keys.pickAll} onClear={keys.clear}>
      <PickAction label="Make cards" icon="card" disabled={bare.length === 0} onPress={() => void makeCards(bare)} />
      <PickAction label="Insert into a page" icon="move-to" open={open === "insert"} onPress={() => flip("insert")}>
        {open === "insert" && <Choices label="Insert into a page" items={insertEntries(marks)} onClose={close} />}
      </PickAction>
      <PickAction label="Copy text" icon="copy" onPress={() => copyMarks(marks)} />
      <PickAction label="Colour" icon="palette" open={open === "colour"} onPress={() => flip("colour")}>
        {open === "colour" && <Choices label="Colour" items={colourEntries(marks, null)} onClose={close} />}
      </PickAction>
      <PickAction label="Remove" keys="Del" icon="trash" danger onPress={() => void removeMarks(marks)} />
    </PickBar>
  );
}
