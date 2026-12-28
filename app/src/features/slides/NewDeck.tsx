import { useEffect, useRef, useState } from "react";

import { Button, IconButton } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Segmented } from "../../ui/Segmented";
import { Words } from "../../ui/Words";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { hasLook } from "./brand-host";
import { ImportButton } from "./ImportButton";
import { MINE, makeDeck } from "./make-deck";
import { NotePicker } from "./NotePicker";
import { PurposeRow, PurposeStrip } from "./PurposeRow";
import { startFromNote } from "./start-from";
import { useDecks } from "./store";
import { TemplateGallery, slideShapes } from "./TemplateGallery";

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
  const [purpose, setPurpose] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The project's own look, when it chose one, and whether the deck starts with it: until a design is picked, or this is turned off.
  const [offered, setOffered] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    let live = true;
    setOffered(null);
    setFollow(true);
    const client = useWorkspace.getState().client;
    if (client && project) void hasLook(client, project).then((has) => live && has && setOffered(project));
    return () => {
      live = false;
    };
  }, [project]);
  const look = offered !== null && follow;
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
      // A deck nobody named takes its name from what is written on its first slide.
      const path = await makeDeck(client, { ...(title.trim() ? { title: title.trim() } : {}), project: project || null, template: look ? FIRST : design, projectLook: look, size: { w: size.w, h: size.h }, examples, ...(purpose ? { purpose } : {}) });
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
          <section aria-label="What is it for?" className="mb-5 flex flex-col gap-2">
            <h3 className="text-12 font-medium text-muted">What is it for?</h3>
            <PurposeRow value={purpose} onPick={setPurpose} />
            {purpose ? <PurposeStrip purpose={purpose} template={design} size={size} /> : null}
          </section>
          {offered && (
            <label className="mb-3 flex items-center gap-2 text-13">
              <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} className="size-3.5 accent-[var(--color-accent)]" />
              Start with the look of “{projects(notes).find((each) => each.project === offered)?.title ?? offered}”
            </label>
          )}
          <TemplateGallery
            value={look ? "" : design}
            onPick={(name) => {
              setFollow(false);
              setPicked(name);
            }} size={size} purpose={purpose} onEnter={() => void create()} onLeave={onClose} />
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
          <select aria-label="Project" value={project} onChange={(event) => setProject(event.target.value)} className="ui-field w-auto max-w-[min(150px,18vw)]">
            <option value="">No project</option>
            {projects(notes).map((each) => (
              <option key={each.path} value={each.project ?? ""}>
                {each.title}
              </option>
            ))}
          </select>
          {!own && !look && (
            <select aria-label="Slide shape" value={size.name} onChange={(event) => setShape(event.target.value)} className="ui-field w-auto">
              {shapes.map((each) => (
                <option key={each.name}>{each.name}</option>
              ))}
            </select>
          )}
          {purpose ? null : (
            <label className="flex items-center gap-1.5 text-13 text-muted">
              <input type="checkbox" checked={examples} onChange={(event) => setExamples(event.target.checked)} className="size-3.5 accent-[var(--color-accent)]" />
              Include example slides
            </label>
          )}
          <Button type="submit" tone="primary" size="lg" disabled={busy} className="ml-auto">
            <Words room="Creating…">{busy ? "Creating…" : "Create"}</Words>
          </Button>
        </form>
      )}
    </Modal>
  );
}
