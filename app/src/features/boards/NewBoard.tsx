import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import type { BoardTemplate } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { BoardThumb } from "./BoardThumb";
import { useBoards } from "./store";

/** The templates to start from; none until they are read, or when they cannot be. */
function useTemplates(): BoardTemplate[] {
  const client = useWorkspace((s) => s.client);
  const [list, setList] = useState<BoardTemplate[]>([]);
  useEffect(() => {
    let live = true;
    client?.boardTemplates().then(
      (found) => live && setList(found),
      // An empty board can be made all the same.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client]);
  return list;
}

/** What to start from, as a small picture with its name. */
function Choice({ title, board, chosen, onChoose }: { title: string; board: BoardTemplate["board"] | null; chosen: boolean; onChoose: () => void }) {
  return (
    <label className="block w-[132px] cursor-pointer">
      <input type="radio" name="board-template" className="peer sr-only" checked={chosen} onChange={onChoose} aria-label={title} />
      <span className="block h-[84px] rounded-lg border border-line bg-panel p-2 peer-checked:border-accent peer-checked:ring-1 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">{board && <BoardThumb board={board} />}</span>
      <span className={`mt-1 block truncate text-12 ${chosen ? "font-medium text-ink" : "text-muted"}`} title={title}>
        {title}
      </span>
    </label>
  );
}

/** Title, project and what to start from for a new whiteboard; it opens once made. */
export function NewBoard() {
  const notes = useWorkspace((s) => s.notes);
  const templates = useTemplates();
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState<string | null>(null);
  const [project, setProject] = useState(() => useBoards.getState().draftProject ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The button it was opened with has the focus again when nothing is made.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => useBoards.setState({ creating: false, draftProject: null });
  const giveUp = () => {
    flushSync(close);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  // A template names the board when the person does not.
  const from = templates.find((t) => t.id === template);
  const name = title.trim() || (from?.title ?? "");

  const create = async () => {
    const client = useWorkspace.getState().client;
    if (!client || !name || busy) return;
    setBusy(true);
    try {
      const path = await (from ? client.createBoardFrom(name, project || null, from.id) : client.createBoard(name, project || null));
      await useBoards.getState().load();
      close();
      useWorkspace.getState().openPath(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="New whiteboard"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
      onKeyDown={(e) => e.key === "Escape" && giveUp()}
      className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas p-3 shadow-card"
    >
      {/* In a box of its own: the field shows its place itself, not the frame around the whole form. */}
      <div className="flex min-w-[200px] flex-1">
        <input
          autoFocus
          aria-label="Title"
          placeholder={from ? from.title : "Name it, e.g. Trip ideas"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-14 outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/15"
        />
      </div>
      <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)} className="h-9 rounded-lg border border-line bg-canvas px-2 text-13 outline-none focus:border-accent">
        <option value="">No project</option>
        {projects(notes).map((p) => (
          <option key={p.path} value={p.project ?? ""}>
            {p.title}
          </option>
        ))}
      </select>
      <button type="submit" disabled={!name || busy} className="h-9 rounded-lg bg-accent px-4 text-13 font-medium text-on-accent shadow-card transition hover:brightness-110 disabled:opacity-50">
        Create
      </button>
      <button type="button" onClick={giveUp} className="h-9 rounded-lg px-3 text-13 text-muted hover:bg-hover hover:text-ink">
        Cancel
      </button>
      {templates.length > 0 && (
        <fieldset className="mt-1 flex w-full flex-wrap gap-3">
          <legend className="mb-2 text-12 text-muted">Start from</legend>
          <Choice title="Empty whiteboard" board={null} chosen={!from} onChoose={() => setTemplate(null)} />
          {templates.map((t) => (
            <Choice key={t.id} title={t.title} board={t.board} chosen={t === from} onChoose={() => setTemplate(t.id)} />
          ))}
        </fieldset>
      )}
      {from?.own && (
        <button
          type="button"
          className="h-7 rounded-md px-2 text-12 text-muted hover:bg-hover hover:text-ink"
          onClick={() => {
            close();
            useWorkspace.getState().openPath(from.id);
          }}
        >
          Edit this template
        </button>
      )}
      {error && (
        <p role="alert" className="w-full text-13 text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
