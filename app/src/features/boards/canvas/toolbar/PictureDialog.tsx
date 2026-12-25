// "Save as a picture": what to show, as which file, light or dark, with the
// picture itself above the choices. Loads with all that draws when opened.

import { useEffect, useMemo, useState } from "react";

import { Button } from "../../../../ui/Button";
import { Modal } from "../../../../ui/Modal";
import { Segmented } from "../../../../ui/Segmented";
import { slides } from "../model/slides";
import type { BoardController } from "../state/controller";
import { closeExport, usePictureDialog } from "../state/picture/open";
import type { Part } from "../state/picture/part";
import { copyPictureOf, previewer, savePicture, type Kind } from "../state/picture/save";

export default function PictureDialog({ board }: { board: BoardController }) {
  const asked = usePictureDialog((s) => s.asked);
  return asked?.board === board ? <Choose board={board} start={asked.part} /> : null;
}

const KINDS = [
  { value: "png", label: "PNG" },
  { value: "pdf", label: "PDF" },
  { value: "svg", label: "SVG" },
] as const;

const LOOKS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

const PAGES = "pages";

function Choose({ board, start }: { board: BoardController; start: Part }) {
  const sections = useMemo(() => slides(board.doc.nodes), [board]);
  const [what, setWhat] = useState(start.of === "section" ? start.id : start.of);
  const [kind, setKind] = useState<Kind>("png");
  const [look, setLook] = useState<"light" | "dark">("light");
  const [busy, setBusy] = useState(false);
  const pages = what === PAGES;
  const part = useMemo<Part>(() => {
    if (what === "picked" && start.of === "picked") return start;
    return sections.some((section) => section.id === what) ? { of: "section", id: what } : { of: "all" };
  }, [what, start, sections]);
  const [draw] = useState(() => previewer(board));
  const [trouble, setTrouble] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    draw(part, look === "dark").then(
      (svg) => live && setPreview(svg),
      (err: unknown) => live && setTrouble(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, [draw, part, look]);

  const run = async (make: () => Promise<boolean>) => {
    setBusy(true);
    const done = await make();
    setBusy(false);
    if (done) closeExport();
  };
  // Pages of their own are a PDF's: choosing them chooses it.
  const choose = (value: string) => {
    setWhat(value);
    if (value === PAGES) setKind("pdf");
  };
  const chooseKind = (value: Kind) => {
    setKind(value);
    if (pages && value !== "pdf") setWhat("all");
  };
  return (
    <Modal label="Save as a picture or PDF" onClose={closeExport} className="w-[min(560px,92vw)] p-5">
      <h2 className="text-16 font-semibold">Save as a picture or PDF</h2>
      <div className="mt-3 flex h-[260px] items-center justify-center overflow-hidden rounded-lg border border-line bg-panel p-3">
        {preview ? <img src={preview} alt="How the picture will look" className="max-h-full max-w-full object-contain" /> : <p className="text-13 text-muted">{trouble ? `The picture could not be drawn: ${trouble}` : preview === null ? "" : "There is nothing here to draw yet"}</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="min-w-[180px] flex-1 text-13 text-muted">
          What to show
          <select value={what} onChange={(e) => choose(e.target.value)} className="mt-1 block h-8 w-full rounded-lg border border-line-strong bg-canvas px-2 text-13 text-ink outline-none focus:border-accent">
            <option value="all">The whole board</option>
            {start.of === "picked" && <option value="picked">What is picked</option>}
            {sections.length > 0 && <option value={PAGES}>Each section on its own page</option>}
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.label || "Section"}
              </option>
            ))}
          </select>
        </label>
        <Segmented label="File" value={kind} choices={KINDS} onChange={chooseKind} radio />
        <Segmented label="Colours" value={look} choices={LOOKS} onChange={setLook} radio />
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={closeExport}>Cancel</Button>
        <Button disabled={busy || !preview || pages} onClick={() => void run(() => copyPictureOf(board, part, look === "dark"))}>
          Copy picture
        </Button>
        <Button tone="primary" disabled={busy || !preview} onClick={() => void run(() => savePicture(board, { part, kind, dark: look === "dark", pages }))}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </Modal>
  );
}
