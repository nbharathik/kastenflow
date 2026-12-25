import { type JSX, useEffect, useMemo, useState } from "react";

import type { PngScale } from "../../export/png.ts";
import { pixelsOf } from "../../export/raster.ts";
import { type ExportChoices, type ExportFormat, FORMATS, type PageSteps, type PptxSteps, keepChoices, readChoices } from "../exporting/choices.ts";
import { ExportPreview, previewPages } from "../exporting/ExportPreview.tsx";
import { essential } from "../preflight/gate.ts";
import { runPreflight } from "../preflight/preflight.ts";
import { PreflightPanel } from "../preflight/PreflightPanel.tsx";
import type { PreflightIssue, PreflightReport } from "../preflight/types.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented, Toggle } from "../ui/Fields.tsx";
import { useEditorValue } from "../useEditor.ts";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";
import "../exporting/export-dialog.css";

const PPTX_STEPS: { value: PptxSteps; label: string }[] = [
  { value: "animate", label: "With animations" },
  { value: "expand", label: "A slide for each step" },
  { value: "final", label: "Only the finished slides" },
];

const HINTS: Record<ExportFormat, string> = {
  pdf: "One slide to a page. The words can be searched and copied, and links work.",
  pptx: "Words, shapes, tables and charts stay editable. Hidden slides come along, still hidden.",
  png: "One picture is saved as a PNG file, several as a zip file of them.",
  html: "One file that shows the slides in any browser and works offline.",
  markdown: "The words, tables and code of the slides as plain text.",
};

/** A PowerPoint file has the hidden slides too, and as many more as its steps need. */
const UNITS: Record<ExportFormat, string | null> = { pdf: "page", pptx: null, png: "picture", html: "slide", markdown: null };

const NOTES: Record<Exclude<ExportFormat, "png">, string> = {
  pdf: "Speaker notes under each slide (handout)",
  pptx: "Speaker notes",
  html: "Speaker notes in the page",
  markdown: "Speaker notes",
};

/** The pictures the deck names and the host has not: the one thing worth stopping for. */
function useMissing(session: EditorSession, format: ExportFormat): PreflightReport | null {
  const [report, setReport] = useState<PreflightReport | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    runPreflight(session, session.host, format, { lint: false, job: { signal: stop.signal } }).then(
      (found) => stop.signal.aborted || setReport(essential(found)),
      // A check that cannot be made is not in the way of the export, which says itself what it could not write.
      () => undefined,
    );
    return () => stop.abort();
  }, [session, format]);
  return report && report.errors.length > 0 ? report : null;
}

/**
 * Everything that leaves the editor: which slides, as what, with the few choices of that kind of file, and the first pages as they
 * will be. "Print…" opens the browser's print dialog, for paper and for handouts with notes.
 */
export function ExportDialog({ session, ui, onClose, format: opened = "pdf" }: DialogProps & { format?: ExportFormat }): JSX.Element {
  const [format, setFormat] = useState<ExportFormat>(opened);
  const [choices, setChoices] = useState<ExportChoices>(readChoices);
  const deck = useEditorValue(session, (state) => state.deck);
  const slide = session.slide;
  const missing = useMissing(session, format);
  const { scope, steps, pptxSteps, scale } = choices;
  const { actions } = ui;
  const change = (part: Partial<ExportChoices>): void => setChoices((now) => ({ ...now, ...part }));

  const noted = format !== "png";
  const notes = noted && choices.notes[format];
  const handout = format === "pdf" && notes;
  const stepped = deck.slides.some((one) => (one.steps ?? 0) > 0 && (scope === "current" ? one.id === slide.id : !one.hidden));
  const pages = useMemo(() => previewPages(deck, slide, format, choices), [deck, slide, format, choices]);
  const outline = useMemo(() => (format === "markdown" ? new TextDecoder().decode(session.exports.markdown({ scope, notes }).file.bytes) : null), [session, format, scope, notes, deck]);
  const imageUrl = useMemo(() => (path: string) => session.host.imageUrl(path), [session]);
  const pixels = pixelsOf(deck.size.w, deck.size.h, scale);

  const leave = (go: () => void): void => {
    keepChoices(choices);
    onClose();
    go();
  };
  const save = (): void =>
    leave(() => {
      // Only what differs from the whole deck is said: a host with an action of its own may know nothing of the rest.
      const part = scope === "current" ? { scope } : {};
      const checked = missing ? { checked: true } : {};
      if (format === "pdf") actions.pdf?.({ steps, ...part });
      else if (format === "png") actions.png?.({ scope, scale, steps }, ...(missing ? [true] : []));
      else actions.exportAs?.(format, { notes, ...(format === "pptx" ? { steps: pptxSteps } : {}), ...part, ...checked });
    });
  const print = (): void => leave(() => actions.print?.({ steps, notes }));
  const show = (issue: PreflightIssue): void => {
    if (issue.slide) session.goTo(issue.slide);
    if (issue.slide && issue.element) session.select([issue.element]);
    onClose();
  };
  const can = format === "pdf" ? actions.pdf !== undefined && !handout : format === "png" ? actions.png !== undefined : actions.exportAs !== undefined;

  return (
    <Dialog
      title="Export"
      width={760}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          {format === "pdf" ? (
            // The print dialog has a range of pages of its own.
            <TextButton onClick={print} disabled={actions.print === undefined || scope === "current"}>
              Print…
            </TextButton>
          ) : null}
          <TextButton primary onClick={save} data-autofocus="" disabled={!can || (format !== "markdown" && pages.length === 0)}>
            {FORMATS.find((one) => one.value === format)?.save}
          </TextButton>
        </>
      }
    >
      <div className="ks-xp-kinds">
        <Segmented<ExportFormat> label="Kind of file" value={format} options={FORMATS.map(({ value, label, title }) => ({ value, label, title }))} onPick={setFormat} />
      </div>
      <div className="ks-xp">
        <ExportPreview deck={deck} pages={pages} unit={UNITS[format]} outline={outline} handout={handout} imageUrl={imageUrl} />
        <div className="ks-xp-choices">
          <div className="ks-dg-field">
            <span className="ks-dg-label">Slides</span>
            <Segmented<ExportChoices["scope"]>
              label="Slides"
              value={scope}
              options={[
                { value: "all", label: "All slides", title: "Every slide that is not hidden" },
                { value: "current", label: "This slide", title: "Only the slide being edited" },
              ]}
              onPick={(picked) => change({ scope: picked })}
            />
          </div>
          {stepped && format === "pptx" ? (
            <fieldset className="ks-xp-radios">
              <legend className="ks-dg-label">Slides with steps</legend>
              {PPTX_STEPS.map(({ value, label }) => (
                <label key={value}>
                  <input type="radio" name="ks-xp-steps" checked={pptxSteps === value} onChange={() => change({ pptxSteps: value })} />
                  {label}
                </label>
              ))}
            </fieldset>
          ) : null}
          {stepped && (format === "pdf" || format === "png") ? (
            <div className="ks-dg-field">
              <span className="ks-dg-label">Slides with steps</span>
              <Segmented<PageSteps>
                label="Slides with steps"
                value={steps}
                options={[
                  { value: "final", label: "Once", title: "Each slide once, as it ends" },
                  { value: "each", label: "Every step", title: `A ${format === "png" ? "picture" : "page"} for every step of a slide that has steps` },
                ]}
                onPick={(picked) => change({ steps: picked })}
              />
            </div>
          ) : null}
          {format === "png" ? (
            <div className="ks-dg-field">
              <span className="ks-dg-label">Size</span>
              <Segmented<`${PngScale}`>
                label="Size"
                value={`${scale}`}
                options={([1, 2, 4] as const).map((n) => ({ value: `${n}` as const, label: `${n}×`, title: `${n === 1 ? "One pixel" : `${n === 2 ? "Two" : "Four"} pixels`} to a unit: ${Math.round(deck.size.w * n)} pixels wide` }))}
                onPick={(picked) => change({ scale: Number(picked) as PngScale })}
              />
              {pixels ? <span className="ks-sp-hint">{`${pixels.w} × ${pixels.h} pixels`}</span> : null}
            </div>
          ) : null}
          {noted ? <Toggle label={NOTES[format]} on={notes} onChange={(on) => change({ notes: { ...choices.notes, [format]: on } })} /> : null}
          <p className="ks-sp-hint">{hintOf(format, notes, stepped && pptxSteps === "animate")}</p>
        </div>
      </div>
      {missing ? <PreflightPanel deck={deck} report={missing} checking={false} onShow={show} /> : null}
    </Dialog>
  );
}

function hintOf(format: ExportFormat, notes: boolean, animated: boolean): string {
  if (format === "pdf" && notes) return "Handouts are made by the print dialog: use Print… and choose “Save as PDF” there for a file.";
  if (format === "html" && notes) return `${HINTS.html} Anyone who has the file can read the notes.`;
  if (format === "pptx" && animated) return `${HINTS.pptx} A slide with a step PowerPoint cannot animate becomes a slide for each step.`;
  return HINTS[format];
}
