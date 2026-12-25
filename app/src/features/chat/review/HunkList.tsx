// A text change drawn one change at a time, each as the page would look and
// with Keep and Undo. Keep is the agent's change; Undo leaves that part as the
// page has it. Nothing is written here: the choices go back to the card, which
// writes them as one change when the person applies them.

import { useMemo } from "react";

import { made, type TextChange, type TextChanges } from "../../changes/text-changes";
import { DrawnChange } from "../../review/DrawnChange";

interface Props {
  path: string;
  all: TextChanges;
  /** The changes the person undid, by index. */
  undone: ReadonlySet<number>;
  disabled: boolean;
  label: string;
  onChoose(index: number, keep: boolean): void;
}

export function HunkList({ path, all, undone, disabled, label, onChoose }: Props) {
  return (
    <ol className="kc-hunks" aria-label={label}>
      {all.changes.map((change, index) => {
        const out = undone.has(index);
        const name = `Change ${index + 1} of ${all.changes.length}`;
        return (
          <li key={change.id} className="kc-hunk" data-undone={out || undefined}>
            <div className="kc-hunk-head">
              <span className="kc-hunk-name">
                {name}
                <span className="sr-only">{out ? ", undone" : ", kept"}</span>
              </span>
              <span className="kc-hunk-choice" role="group" aria-label={name}>
                <button type="button" aria-pressed={!out} disabled={disabled} aria-label={`Keep ${name.toLowerCase()}`} onClick={() => onChoose(index, true)}>
                  Keep
                </button>
                <button type="button" aria-pressed={out} disabled={disabled} aria-label={`Undo ${name.toLowerCase()}`} onClick={() => onChoose(index, false)}>
                  Undo
                </button>
              </span>
            </div>
            <One path={path} all={all} change={change} label={name} />
          </li>
        );
      })}
    </ol>
  );
}

/** One change, drawn as if it were the only one. */
function One({ path, all, change, label }: { path: string; all: TextChanges; change: TextChange; label: string }) {
  const after = useMemo(() => made(all, change), [all, change]);
  return <DrawnChange path={path} before={all.before} after={after} label={label} />;
}
