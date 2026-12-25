// A new project: its name, and what it starts with. Enter makes it empty at
// once; a press on a picture makes it with those pages in it, as one change
// that Undo takes back. A picture pressed before there is a name waits for it.

import "./new-project.css";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { SetupInfo } from "../../../../../lib/vault/project-types";
import { Kbd } from "../../../../../ui/Kbd";
import { Modal } from "../../../../../ui/Modal";
import { openImport, useImportJob } from "../../../../import/job";
import { useWorkspace } from "../../../../workspace/store";
import { createFromSetup, createProject } from "../../create-project";
import { SetupPicture } from "./SetupPicture";

interface Choice {
  id: string;
  name: string;
  /** What it brings, in a few words. */
  brings: string;
  files?: readonly string[];
  setup?: SetupInfo;
}

const EMPTY: Choice = { id: "empty", name: "Empty", brings: "A page to write in" };
const FOLDER: Choice = { id: "folder", name: "From a folder", brings: "Notes you have on this computer" };
/** The app's own, in the order they are offered; one it does not name yet comes after them. */
const ORDER = ["writing", "presentation", "course", "experiment", "trip", "research"];
const place = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

/** "Outline, draft, style sheet": a setup's files by their names. */
export function bringsOf(files: readonly string[]): string {
  const names = files.filter((f) => !f.endsWith(".svg")).map((f) => f.slice(f.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
  const text = names.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const choiceOf = (setup: SetupInfo): Choice => ({ id: setup.id, name: setup.name, brings: bringsOf(setup.files), files: setup.files, setup });

/** How many pictures stand in a row, as they are laid out now. */
function perRow(tiles: readonly HTMLElement[]): number {
  const next = tiles.findIndex((el) => el.offsetTop > tiles[0]!.offsetTop);
  return next > 0 ? next : tiles.length;
}

export function NewProject({ onClose }: { onClose(): void }) {
  const title = useId();
  const client = useWorkspace((s) => s.client);
  const [setups, setSetups] = useState<SetupInfo[]>([]);
  const [name, setName] = useState("");
  /** The picture pressed while there was no name. */
  const [chosen, setChosen] = useState<Choice>(EMPTY);
  const [at, setAt] = useState(0);
  const busy = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    client?.listSetups().then(
      (list) => live && setSetups(list),
      () => {
        // An empty project needs none.
      },
    );
    return () => {
      live = false;
    };
  }, [client]);

  const { own, mine } = useMemo(
    () => ({
      own: [EMPTY, ...setups.filter((s) => !s.saved).sort((a, b) => place(a.id) - place(b.id)).map(choiceOf), FOLDER],
      mine: setups.filter((s) => s.saved).map(choiceOf),
    }),
    [setups],
  );

  const make = async (choice: Choice) => {
    if (busy.current) return;
    if (choice === FOLDER) {
      if (useImportJob.getState().busy === null) useImportJob.setState({ from: "markdown", project: name.trim(), plan: null, done: null, error: null });
      onClose();
      return openImport();
    }
    if (!name.trim()) {
      setChosen(choice);
      return field.current?.focus();
    }
    busy.current = true;
    const made = await (choice.setup ? createFromSetup(name, choice.setup) : createProject(name));
    busy.current = false;
    // Refused: the notice says why, and the name is still here.
    if (made) onClose();
  };

  const go = (to: number) => {
    const tiles = [...(grid.current?.querySelectorAll<HTMLElement>("[data-start]") ?? [])];
    if (to < 0) return field.current?.focus();
    tiles[Math.min(to, tiles.length - 1)]?.focus();
  };
  const onGridKey = (event: KeyboardEvent) => {
    const tiles = [...(grid.current?.querySelectorAll<HTMLElement>("[data-start]") ?? [])];
    const row = perRow(tiles);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row }[event.key];
    if (step === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    // ← at the first one stays; ↑ from the first row goes back to the name.
    go(event.key === "ArrowLeft" ? Math.max(0, at + step) : at + step);
  };

  const tile = (choice: Choice, i: number) => (
    <button
      key={choice.id}
      type="button"
      data-start={choice.id}
      tabIndex={i === at ? 0 : -1}
      aria-pressed={choice === FOLDER ? undefined : choice.id === chosen.id}
      title={choice.setup?.summary}
      className="kasten-make-start"
      onFocus={() => setAt(i)}
      onClick={() => void make(choice)}
    >
      <SetupPicture id={choice.id} files={choice.files} />
      <span className="kasten-make-name">{choice.name}</span>
      <span className="kasten-make-brings">{choice.brings}</span>
    </button>
  );

  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog kasten-make">
      <h2 id={title} className="kasten-make-title">
        New project
      </h2>
      <form
        className="kasten-make-field"
        onSubmit={(event) => {
          event.preventDefault();
          void make(chosen);
        }}
      >
        <input
          ref={field}
          autoFocus
          type="text"
          className="ui-field"
          aria-label="Project name"
          placeholder="Name of the project"
          spellCheck={false}
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            go(0);
          }}
        />
        <span className="kasten-make-enter" aria-live="polite">
          {name.trim() ? (
            <>
              <Kbd keys="Enter" /> {chosen === EMPTY ? "makes it empty" : `makes it from ${chosen.name}`}
            </>
          ) : chosen === EMPTY ? null : (
            `${chosen.name}: now its name`
          )}
        </span>
      </form>
      <div ref={grid} role="group" aria-label="Start with" onKeyDown={onGridKey}>
        <div className="kasten-make-starts">{own.map(tile)}</div>
        {mine.length > 0 && (
          <>
            <h3 className="kasten-make-mine">Your setups</h3>
            <div className="kasten-make-starts">{mine.map((choice, i) => tile(choice, own.length + i))}</div>
          </>
        )}
      </div>
    </Modal>
  );
}
