// The note's own tags in a project's table: chips; editing opens the vault's
// tags beside the cell, to add or take off, or to create one by typing it.
// A change is one `tags` change of a batch, as the selection bar makes.

import { useMemo, useRef, type KeyboardEvent } from "react";

import { titleOf } from "../../../../workspace/names";
import { useWorkspace } from "../../../../workspace/store";
import { cleanTag } from "../../../../library/bulk";
import { knownTags } from "../../../../panel/properties/TagEditor";
import { useTags } from "../../../store";
import type { CellProps } from "../Cell";
import { usePending, useCellHandle, type Move } from "../context";
import { sameText } from "../format";
import { runBatchChanges } from "../bulk-run";
import { Chip, OptionMenu } from "./OptionMenu";

const NO_OPTIONS: readonly string[] = [];

/** The keys of an active, not editing, tags cell: Enter, Space and F2 open it; a character starts a search. */
function tagsKey(e: KeyboardEvent, edit: (typed?: string | null) => void): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === "Enter" || e.key === " " || e.key === "F2") {
    edit();
    return true;
  }
  if (e.key.length === 1) {
    edit(e.key);
    return true;
  }
  return false;
}

export function TagsCell({ note, column, row, col, active, editing, seed, ctx, id }: CellProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas);
  // While changes are on their way, the next one is worked out from the last one asked for.
  const flight = useRef<{ n: number; tags: string[] }>({ n: 0, tags: [] });
  const [shown, save] = usePending(note.tags, async (next) => {
    const f = flight.current;
    const from = f.n > 0 ? f.tags : note.tags;
    const list = next as string[];
    const add = list.filter((t) => !from.some((o) => sameText(o, t)));
    const remove = from.filter((o) => !list.some((t) => sameText(o, t)));
    if (add.length + remove.length === 0) return true;
    f.n++;
    f.tags = list;
    const run = await runBatchChanges([{ kind: "tags", path: note.path, add, remove }], `Change the tags of ${note.path}`, [note.path]);
    f.n--;
    return run !== null;
  });
  const tags = Array.isArray(shown) ? (shown as string[]) : [];
  const options = useMemo(() => knownTags(notes, schemas), [notes, schemas]);
  const edit = (typed: string | null = null) => ctx.edit(note.path, column.key, typed);
  const finish = (move: Move = null, refocus = true) => ctx.done(note.path, column.key, move, refocus);
  useCellHandle(ctx, active && !editing, (e) => tagsKey(e, edit));
  const toggle = (tag: string) => save(tags.some((t) => sameText(t, tag)) ? tags.filter((t) => !sameText(t, tag)) : [...tags, tag]);
  return (
    <div
      ref={anchor}
      role="gridcell"
      id={id}
      aria-selected={active}
      className={`kasten-table-cell is-tags${active ? " is-active" : ""}${editing ? " is-editing" : ""}`}
      onClick={() => {
        if (editing) return;
        ctx.activate(row, col);
        edit();
      }}
    >
      <span className="kasten-table-chips" title={tags.map((t) => `#${t}`).join(" ") || undefined}>
        {tags.map((tag) => (
          <Chip key={tag} text={tag} options={NO_OPTIONS} />
        ))}
      </span>
      {editing && (
        <OptionMenu
          anchor={anchor}
          label={`Tags of ${titleOf(note)}`}
          options={options}
          chosen={tags}
          multi
          seed={seed}
          onPick={toggle}
          onCreate={(text) => {
            const tag = cleanTag(text);
            // Typing a tag the note has (with or without the #) is not asking to take it off.
            if (tag) {
              if (!tags.some((t) => sameText(t, tag))) toggle(tag);
            }
            else useWorkspace.getState().toast("A tag has letters, digits, - _ or /");
          }}
          onRemove={(tag) => save(tags.filter((t) => t !== tag))}
          onClose={finish}
        />
      )}
    </div>
  );
}
