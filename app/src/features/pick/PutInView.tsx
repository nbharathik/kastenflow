// "Put in a view": the picked pages as a list, a table, a gallery or a board in
// a page. One click on the kind does it, and Enter takes the list; a name is
// only a heading. Which page it lands in is asked only when none is open.
// Nothing changes in the picked pages, unless they are added to a database:
// that gives them its tag, and says so.

import "../pages/editor/styles/tokens.css";

import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { useOccludesElement } from "../browser/occlusion";
import { counted } from "../library/bulk";
import { Picker, useReturnFocus, useStaysInside, type PickerOption } from "../library/Picker";
import type { PagesKind } from "../pages-view/form";
import { useTags } from "../tags/store";
import { tagChanges } from "../tags/views/table/bulk-changes";
import { iconOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import type { PutInViewProps } from "./put-in-view";
import { PutPlace } from "./put-place";
import { newPageWith, openPagePath, putInOpenPage, putInOther } from "./put";
import { runAll, tellAll } from "./run-all";

const KINDS: readonly { kind: PagesKind; label: string; icon: IconName }[] = [
  { kind: "list", label: "List", icon: "list" },
  { kind: "table", label: "Table", icon: "table" },
  { kind: "gallery", label: "Gallery", icon: "gallery" },
  { kind: "kanban", label: "Board", icon: "kanban" },
];

/** The view asked for, while it is asked which page it goes in. */
interface Chosen {
  kind: PagesKind;
  name: string;
}

export function PutInView({ rows, within, onClose, onDone }: PutInViewProps) {
  const here = useContext(PutPlace);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [database, setDatabase] = useState(false);
  const running = useRef(false);

  /** One thing at a time; what was picked stays picked when it did not work. */
  const run = async (work: () => Promise<boolean>) => {
    if (running.current) return;
    running.current = true;
    try {
      if (await work()) onDone();
      onClose();
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
      onClose();
    } finally {
      running.current = false;
    }
  };
  const choose = (view: Chosen) => {
    if (here?.view.editable) return void run(() => putInOpenPage({ ...view, rows, place: here }));
    // Links picked in a page that can only be read go to another one.
    const page = here ? null : openPagePath();
    if (page) return void run(() => putInOther({ ...view, rows, page }));
    setChosen(view);
  };

  if (database) return <Databases rows={rows} within={within} onClose={onClose} onPick={(tag) => void run(() => addToDatabase(rows, tag))} />;
  if (chosen) return <WhichPage rows={rows} within={within} onClose={onClose} onPick={(page) => void run(() => (page === null ? newPageWith({ ...chosen, rows }) : putInOther({ ...chosen, rows, page })))} />;
  return <Kinds count={rows.length} within={within} onClose={onClose} onChoose={choose} onDatabase={() => setDatabase(true)} />;
}

function Kinds({ count, within, onClose, onChoose, onDatabase }: { count: number; within: PutInViewProps["within"]; onClose(): void; onChoose(view: Chosen): void; onDatabase(): void }) {
  const [name, setName] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useReturnFocus();
  useOccludesElement(box);
  useStaysInside(box);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (!within.current?.contains(event.target as Node)) close.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [within]);

  const last = KINDS.length;
  const choose = (index: number) => {
    const picked = KINDS[index];
    if (picked) onChoose({ kind: picked.kind, name: name.trim() });
    else onDatabase();
  };
  const row = (index: number) => ({
    id: `${id}-${index}`,
    type: "button" as const,
    role: "option",
    "aria-selected": index === at,
    tabIndex: -1,
    onMouseMove: () => setAt(index),
    onClick: () => choose(index),
    className: `flex w-full items-center gap-2 rounded-md px-2 text-left ${index === at ? "bg-(--notion-hover)" : ""}`,
  });
  return (
    <div
      ref={box}
      role="dialog"
      aria-label="Put in a view"
      className="absolute bottom-full left-0 z-40 mb-2 flex w-72 flex-col overflow-hidden rounded-xl bg-(--notion-menu-bg) text-13 text-ink shadow-(--notion-shadow) starting:translate-y-1 starting:opacity-0 transition"
    >
      <input
        autoFocus
        value={name}
        role="combobox"
        aria-expanded="true"
        aria-label="Name, only a heading"
        aria-controls={`${id}-list`}
        aria-activedescendant={`${id}-${at}`}
        placeholder="Name (only a heading)"
        spellCheck={false}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") onClose();
          else if (event.key === "ArrowDown") setAt((at + 1) % (last + 1));
          else if (event.key === "ArrowUp") setAt((at + last) % (last + 1));
          else if (event.key === "Enter") choose(at);
          else return;
          // Escape closes the panel only, and what is picked stays.
          event.preventDefault();
          event.stopPropagation();
        }}
        className="h-10 border-b border-line bg-transparent px-3 outline-none placeholder:text-muted"
      />
      <div id={`${id}-list`} role="listbox" aria-label={`Put ${count === 1 ? "1 page" : `${count.toLocaleString()} pages`} in a view`} className="p-1">
        {KINDS.map(({ kind, label, icon }, i) => (
          <button key={kind} {...row(i)} className={`${row(i).className} h-8`}>
            <Icon name={icon} className="size-4 text-muted" />
            {label}
          </button>
        ))}
        <div className="my-1 border-t border-line" aria-hidden="true" />
        <button {...row(last)} className={`${row(last).className} py-1.5`}>
          <Icon name="tag" className="size-4 text-muted" />
          <span className="min-w-0 flex-1">
            Add to a database…
            <span className="block text-12 text-muted">Adds its tag to the {count === 1 ? "page" : "pages"}</span>
          </span>
        </button>
      </div>
    </div>
  );
}

function Databases({ rows, within, onClose, onPick }: { rows: readonly NoteMeta[]; within: PutInViewProps["within"]; onClose(): void; onPick(tag: string): void }) {
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const options = useMemo(() => {
    if (!schemas) return null;
    return schemas
      .map(({ name: tag }): PickerOption => {
        const lacking = rows.filter((note) => !note.tags.some((t) => t.toLowerCase() === tag.toLowerCase())).length;
        return { key: tag, label: `#${tag}`, icon: lineIcon("tag"), disabled: lacking === 0, detail: lacking === 0 ? "In it already" : `Adds #${tag}` };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [schemas, rows]);
  return <Picker label="Add to a database" placeholder="Find a database…" options={options} empty="No databases yet" within={within} onClose={onClose} onPick={onPick} />;
}

const NEW = "new";

function WhichPage({ rows, within, onClose, onPick }: { rows: readonly NoteMeta[]; within: PutInViewProps["within"]; onClose(): void; onPick(page: string | null): void }) {
  const notes = useWorkspace((s) => s.notes);
  const options = useMemo((): PickerOption[] => {
    const names = new Map(projects(notes).map((p) => [p.project, titleOf(p)]));
    const picked = new Set(rows.map((note) => note.path));
    const pages = notes
      .filter((n) => (n.kind === "page" || n.kind === "project") && !picked.has(n.path))
      .map((n): PickerOption => ({ key: n.path, label: titleOf(n), icon: iconOf(n), detail: n.locked ? "Locked" : n.project && n.kind !== "project" ? (names.get(n.project) ?? n.project) : undefined }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [{ key: NEW, label: "New page", icon: lineIcon("plus") }, ...pages];
  }, [notes, rows]);
  return <Picker label="Which page?" placeholder="Which page?" options={options} within={within} onClose={onClose} onPick={(key) => onPick(key === NEW ? null : key)} />;
}

/** Gives the pages the tag of a database, with one notice and one Undo. */
async function addToDatabase(rows: readonly NoteMeta[], tag: string): Promise<boolean> {
  const planned = tagChanges(rows, tag);
  if (planned.changes.length === 0) return false;
  const ran = await runAll(planned.changes, { reason: `Add ${counted(planned.changes.map((c) => String(c.path)), "page")} to #${tag}` });
  return tellAll(ran, { noun: "page", did: (what) => `Added ${what} to #${tag}`, undone: `Took them out of #${tag}` });
}
