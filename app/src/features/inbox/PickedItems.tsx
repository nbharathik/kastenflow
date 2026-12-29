// The bar for several picked items: move, tag, whiteboard, trash. Every other
// key works on them too, and one Undo takes back what was done to all.

import { useRef, type ReactNode } from "react";

import { PickAction, PickBar } from "../../ui/PickBar";
import { useListState, type ListKeys } from "../../ui/useListKeys";
import type { Act } from "./ItemPane";
import { ItemPicker, type Asked } from "./ItemPicker";

interface Props {
  keys: ListKeys;
  /** How many rows there are to pick. */
  total: number;
  asked: { what: Asked; paths: readonly string[] } | null;
  onAsked(): void;
  onAct(act: Act): void;
  onAll(): void;
}

export function PickedItems({ keys, total, asked, onAsked, onAct, onAll }: Props) {
  const count = useListState(keys, (s) => s.picked.size);
  const bar = useRef<HTMLDivElement>(null);
  const picker: ReactNode = asked && <ItemPicker {...asked} within={bar} onClose={onAsked} />;
  return (
    <PickBar label="Picked items" count={count} total={total} onPickAll={keys.pickAll} onAll={onAll} onClear={keys.clear} bar={bar}>
      <PickAction label="Move" keys="M" icon="move-to" open={asked?.what === "project"} onPress={() => onAct("move")} />
      <PickAction label="Tag" keys="T" icon="tag" open={asked?.what === "tag"} onPress={() => onAct("tag")} />
      <PickAction label="Whiteboard" keys="B" icon="board" open={asked?.what === "board"} onPress={() => onAct("board")} />
      <PickAction label="Trash" keys="Del" icon="trash" danger onPress={() => onAct("trash")} />
      {picker}
    </PickBar>
  );
}
