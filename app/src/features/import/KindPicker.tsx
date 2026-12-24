// Where the notes are now: one app of several, with what comes across from it
// and how to get the notes out.

import { useRef, type KeyboardEvent } from "react";

import { Icon } from "../../ui/Icon";
import { KINDS, type KindInfo } from "./kinds";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function KindPicker({ picked, disabled, onPick }: { picked: KindInfo; disabled: boolean; onPick(id: string): void }) {
  const group = useRef<HTMLDivElement>(null);
  // One tab stop, and the arrows choose, as in any radio group.
  const move = (event: KeyboardEvent) => {
    const by = STEPS[event.key];
    if (!by || disabled) return;
    event.preventDefault();
    const at = (KINDS.indexOf(picked) + by + KINDS.length) % KINDS.length;
    onPick(KINDS[at]!.id);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[at]?.focus();
  };
  return (
    <section className="kasten-import-from" aria-label={`From ${picked.name}`}>
      <div ref={group} className="kasten-import-kinds" role="radiogroup" aria-label="Where the notes are" onKeyDown={move}>
        {KINDS.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={k === picked} tabIndex={k === picked ? 0 : -1} disabled={disabled} className="kasten-import-kind" onClick={() => onPick(k.id)}>
            <Icon name={k.icon} className="size-4 shrink-0" />
            <span>{k.name}</span>
          </button>
        ))}
      </div>
      <p className="kasten-import-brings">{picked.brings}</p>
      <ol className="kasten-import-steps" aria-label={`Getting your notes from ${picked.name}`}>
        {picked.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}
