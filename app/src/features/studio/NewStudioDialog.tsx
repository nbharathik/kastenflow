import { useEffect, useId, useState } from "react";

import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { useWorkspace } from "../workspace/store";
import { studioCreate, studioStarters, type Starter } from "./studio-backend";
import { useStudios } from "./studios";

/** The words that say the kind cannot change, shown where it is chosen. */
export const FIXED_LINE = "A Studio is a kind of project that cannot be turned into an ordinary project later, and an ordinary project cannot become a Studio. Choose it now.";

/**
 * "New Studio": a name and a starter. A Studio is a project an agent writes whole as a small web
 * page, shown full view; the kind is chosen here, once. The starter is the app's own code and runs as
 * it is made; what an agent writes afterwards waits for "Allow to run".
 */
export function NewStudioDialog({ onClose }: { onClose: () => void }) {
  const heading = useId();
  const [name, setName] = useState("");
  const [starters, setStarters] = useState<Starter[]>([]);
  const [starter, setStarter] = useState("blank");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    studioStarters().then(
      (list) => live && setStarters(list),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const make = () => {
    const title = name.trim();
    if (!title || busy) return;
    setBusy(true);
    setProblem(null);
    studioCreate(title, starter).then(
      async (made) => {
        await useStudios.getState().load();
        // The new project appears in the lists once the workspace has read the vault again.
        await useWorkspace.getState().refresh();
        useWorkspace.getState().openPath(made.path);
        onClose();
      },
      (err: unknown) => {
        setBusy(false);
        setProblem(err instanceof Error ? err.message : typeof err === "string" ? err : "The Studio could not be made.");
      },
    );
  };

  return (
    <Modal labelledBy={heading} onClose={onClose} className="kasten-studio-dialog">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          make();
        }}
      >
        <h2 id={heading} className="text-16 font-semibold">
          New Studio
        </h2>
        <p className="mt-2 text-13 text-muted">{FIXED_LINE}</p>
        <label className="mt-3 block text-13">
          Name
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-8 w-full rounded-md border border-line-strong bg-canvas px-2 text-14 outline-none" placeholder="Trip planner" />
        </label>
        <fieldset className="mt-3">
          <legend className="text-13">Start from</legend>
          {(starters.length > 0 ? starters : [{ id: "blank", name: "Blank", about: "An empty page for your agent to build on." }]).map((s) => (
            <label key={s.id} className="mt-1 flex items-start gap-2 text-13">
              <input type="radio" name="studio-starter" value={s.id} checked={starter === s.id} onChange={() => setStarter(s.id)} className="mt-1" />
              <span>
                <strong>{s.name}</strong>
                <span className="block text-muted">{s.about}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {problem && (
          <p role="alert" className="mt-3 text-13 text-danger">
            {problem}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button tone="primary" size="sm" type="submit" disabled={busy || name.trim() === ""}>
            Make the Studio
          </Button>
        </div>
      </form>
    </Modal>
  );
}
