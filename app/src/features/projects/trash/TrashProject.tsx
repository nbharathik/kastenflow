// The question before a project goes to the trash. It says what goes, counted
// by the core as it would move it, then moves it as one change; the notice
// offers Undo, and the trash keeps it whole.

import { useEffect, useMemo, useRef, useState } from "react";

import type { ProjectContents } from "../../../lib/vault/types";
import { goToPage } from "../../../shell/parts";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { focusIsLost } from "../../../ui/place";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt, projects } from "../../workspace/tree";
import { goesWords } from "./contents";
import { useTrashRequest } from "./request";

/** Where the keyboard was may have gone with the project (its page, its card): then the page that is in front now has it. */
function keepTheKeyboard(): void {
  requestAnimationFrame(() => focusIsLost() && goToPage());
}

export default function TrashProject() {
  const asked = useTrashRequest((s) => s.request?.path ?? null);
  const close = useTrashRequest((s) => s.close);
  const notes = useWorkspace((s) => s.notes);
  const [path, setPath] = useState(asked);
  const [contents, setContents] = useState<ProjectContents | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => [...projects(notes)].sort((a, b) => titleOf(a).localeCompare(titleOf(b))), [notes]);
  const note = path ? noteAt(notes, path) : undefined;
  const title = note ? titleOf(note) : (path ?? "");
  const field = useRef<HTMLSelectElement>(null);

  // Without a project the first thing to do is choose one, so the field has the focus and not Cancel.
  useEffect(() => {
    field.current?.focus();
  }, []);

  useEffect(() => {
    setContents(null);
    setProblem(null);
    const client = useWorkspace.getState().client;
    if (!path || !client) return;
    let live = true;
    client.projectContents(path).then(
      (found) => live && setContents(found),
      (err: unknown) => live && setProblem(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, [path]);

  const move = async () => {
    if (!path) return;
    setBusy(true);
    await useWorkspace.getState().trash(path);
    close();
    keepTheKeyboard();
  };

  return (
    <ConfirmDialog title={asked ? `Move “${title}” to the trash?` : "Move a project to the trash"} confirm="Move to trash" danger busy={busy || !contents} onConfirm={() => void move()} onClose={close}>
      {!asked && (
        <label className="block">
          <span className="mb-1 block text-12 font-medium">Project</span>
          <select ref={field} className="ui-field w-full" value={path ?? ""} disabled={busy} onChange={(event) => setPath(event.target.value || null)}>
            <option value="">Choose a project</option>
            {all.map((p) => (
              <option key={p.path} value={p.path}>
                {titleOf(p)}
              </option>
            ))}
          </select>
        </label>
      )}
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        path && (
          <p role="status" className="text-14 text-ink">
            {contents ? goesWords(title, contents) : "Counting what is in it…"}
          </p>
        )
      )}
      <p>It stays whole there: Undo, or Restore in Trash, puts everything back.</p>
    </ConfirmDialog>
  );
}
