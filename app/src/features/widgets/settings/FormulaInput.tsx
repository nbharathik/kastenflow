// The formula of a sum, with the names of the other parts to put in with a
// click, and what is wrong with it.

import { useMemo, useRef } from "react";

import { useToday } from "../../../lib/use-today";
import { namesOf, slug } from "../model/names";
import { results } from "../model/results";
import { evaluate } from "../model/sums";
import { cells, one } from "../model/table";
import type { Part } from "../model/types";
import { TextInput } from "./inputs";

/** The names a sum can use, without its own; a table's own columns by `table.column`. */
export function namesFor(root: Part, part: Part): string[] {
  return [...namesOf(root)].flatMap(([name, other]) => {
    if (other.path.join(".") === part.path.join(".")) return [];
    if (other.kind !== "table") return [name];
    const columns = cells(one(other, "columns") ?? "").map((column) => `${name}.${slug(column)}`);
    return columns.length ? columns : [name];
  });
}

/** `text` with `name` in place of what is marked, with spaces round it. */
export function putIn(text: string, name: string, from: number, to: number): { text: string; caret: number } {
  const before = text.slice(0, from);
  const after = text.slice(to);
  const put = `${/[^\s(]$/.test(before) ? " " : ""}${name}${/^[\p{L}\p{N}_(]/u.test(after) ? " " : ""}`;
  return { text: before + put + after, caret: before.length + put.length };
}

export function FormulaInput({ id, part, root, value, onChange }: { id: string; part: Part; root: Part; value: string; onChange(value: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const today = useToday();
  const names = useMemo(() => namesFor(root, part), [root, part]);
  const problem = useMemo(() => {
    if (!value.trim()) return null;
    const known = namesOf(root);
    const worked = results(root, new Map(), today);
    // A value that only the drawn widget knows (a number from the vault) counts as 1 here: this looks at how the formula is written.
    const said = evaluate(value, { today, get: (name) => (known.has(name) ? (worked.byName(name) ?? 1) : undefined), title: (name) => known.get(name)?.title, column: (table) => (known.get(table)?.kind === "table" ? [1] : undefined) });
    return "problem" in said ? said.problem : null;
  }, [root, value, today]);

  const add = (name: string) => {
    const input = box.current?.querySelector("input");
    const end = value.length;
    const next = putIn(value, name, Math.min(input?.selectionStart ?? end, end), Math.min(input?.selectionEnd ?? end, end));
    onChange(next.text);
    // The field has the new text after this drawing.
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(next.caret, next.caret);
    });
  };
  return (
    <>
      <div ref={box} className="w-full">
        <TextInput id={id} className="is-mono" spellCheck={false} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-problem`} value={value} onChange={onChange} />
      </div>
      <p id={`${id}-problem`} className="kasten-w-set-note is-problem" hidden={!problem}>
        {problem}
      </p>
      {names.length > 0 && (
        <div className="kasten-w-set-names" role="group" aria-label="Names to put in">
          {names.map((name) => (
            <button key={name} type="button" className="ui-chip" onMouseDown={(event) => event.preventDefault()} onClick={() => add(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
