import { useRef, useState } from "react";

import { Button, IconButton } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Segmented } from "../../ui/Segmented";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { ImportButton } from "./ImportButton";
import { makeChosen } from "./make-deck";
import { NotePicker } from "./NotePicker";
import { startFromNote } from "./start-from";
import { useDecks } from "./store";
import { MINE, TemplateGallery, slideShapes } from "./TemplateGallery";

const FIRST = "Light";

type Source = "design" | "page";
const SOURCES = [
  { value: "design", label: "Designs" },
  { value: "page", label: "From a page" },
] as const;

/**
 * The New deck window: the designs as large pictures, or a page to make slides of. Only they scroll: the foot with the name, the project
 * and Create is always in view. The name may stay empty, and then follows the deck's first title.
 */
export function NewDeck({ fromPage = false, onClose }: { fromPage?: boolean; onClose(): void }) {
  const notes = useWorkspace((s) => s.notes);
  const templates = useDecks((s) => s.templates);
  const [source, setSource] = useState<Source>(fromPage ? "page" : "design");
  const [title, setTitle] = useState("");
  const [project, setProject] = useState(() => useDecks.getState().draftProject ?? "");
  const [picked, setPicked] = useState(FIRST);
  const [shape, setShape] = useState("16:9");
  const [examples, setExamples] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const shapes = slideShapes();
  // One of the person's own templates that was just trashed is no longer picked.
  const design = picked.startsWith(MINE) && !templates.some((info) => `${MINE}${info.path}` === picked) ? FIRST : picked;
  const own = design.startsWith(MINE);
  const size = shapes.find((each) => each.name === shape) ?? shapes[0]!;

  const create = async () => {
    const client = useWorkspace.getState().client;
    if (!client || running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const from = own ? { template: design.slice(MINE.length) } : { design, size: { w: size.w, h: size.h } };
      const path = await makeChosen(client, { title, project: project || null, from, examples });
      onClose();
      useWorkspace.getState().openPath(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal label="New deck" onClose={onClose} className="nd-window">
      <header className="nd-head">
        <h2 className="text-17 font-semibold">New deck</h2>
        <Segmented<Source> label="Start from" value={source} choices={SOURCES} onChange={setSource} />
        <span className="flex-1" />
        <ImportButton project={project || null} title={title} onFailed={setError} className="ui-btn is-quiet">
          Import PowerPoint…
        </ImportButton>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>

      {source === "page" ? (
        <div className="nd-body">
          <NotePicker
            onPick={(note) => {
              onClose();
              void startFromNote(note);
            }}
          />
        </div>
      ) : (
        <div className="nd-body">
          {/* A choice that narrows the designs ("What is it for?") has its place here, over them, and scrolls with them. */}
          <TemplateGallery value={design} onPick={setPicked} size={size} onEnter={() => void create()} onLeave={onClose} />
        </div>
      )}

      {error && (
        <p role="alert" className="px-4 py-2 text-13 text-danger">
          {error}
        </p>
      )}
      {source === "design" && (
        <form
          aria-label="New deck"
          className="nd-foot"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <input autoFocus aria-label="Title" placeholder="Name (or its first title)" value={title} onChange={(event) => setTitle(event.target.value)} className="ui-field min-w-[130px] flex-1 basis-0" />
          <select aria-label="Project" value={project} onChange={(event) => setProject(event.target.value)} className="sh-select h-8 max-w-[min(150px,18vw)]">
            <option value="">No project</option>
            {projects(notes).map((each) => (
              <option key={each.path} value={each.project ?? ""}>
                {each.title}
              </option>
            ))}
          </select>
          {!own && (
            <select aria-label="Slide shape" value={size.name} onChange={(event) => setShape(event.target.value)} className="sh-select h-8">
              {shapes.map((each) => (
                <option key={each.name}>{each.name}</option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-1.5 text-13 text-muted">
            <input type="checkbox" checked={examples} onChange={(event) => setExamples(event.target.checked)} className="size-3.5 accent-[var(--color-accent)]" />
            Include example slides
          </label>
          <Button type="submit" tone="primary" size="lg" disabled={busy} className="ml-auto">
            {busy ? "Creating…" : "Create"}
          </Button>
        </form>
      )}
    </Modal>
  );
}
