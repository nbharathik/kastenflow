// The bar's "Date" (D): one field for the day, read as people write days, with
// its calendar; saving it sets the day on every picked page.

import { useRef, type RefObject } from "react";

import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { DateField } from "../../../ui/DateField";
import { useReturnFocus, useStaysInside } from "../../library/Picker";
import { propOf } from "../../panel/properties/values";

interface Props {
  def: PropDef;
  rows: readonly NoteMeta[];
  within: RefObject<HTMLElement | null>;
  /** Null takes the day away. */
  onSet(day: string | null): void;
  onClose(): void;
}

export function DatePanel({ def, rows, onSet, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const clear = useRef<HTMLButtonElement>(null);
  useReturnFocus();
  useStaysInside(box);
  const days = rows.map((row) => propOf(row.props, def.key));
  const texts = new Set(days.map((day) => (typeof day === "string" ? day : "")));
  // The day they all have, to go on from; nothing where they differ.
  const shared = texts.size === 1 ? [...texts][0]! : "";
  const some = texts.size > 1;
  return (
    <div ref={box} role="dialog" aria-label={`Set ${def.key}`} className="absolute bottom-full left-0 z-40 mb-2 flex w-64 items-center gap-2 rounded-xl bg-(--notion-menu-bg) p-2 text-13 text-ink shadow-(--notion-shadow)">
      <DateField
        value={shared}
        label={def.key}
        autoFocus
        className="ui-field min-w-0 flex-1"
        placeholder={some ? "Different days" : "Add a day"}
        onChange={onSet}
        onLeave={(how) => {
          if (how === "next" && clear.current) clear.current.focus();
          else onClose();
        }}
      />
      {some && (
        <button ref={clear} type="button" className="ui-btn is-quiet is-sm" onMouseDown={(event) => event.preventDefault()} onClick={() => onSet(null)} onBlur={onClose}>
          Clear
        </button>
      )}
    </div>
  );
}
