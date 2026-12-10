import { type JSX, useState } from "react";

import { DEFAULT_PRINT, type PrintOptions } from "../../export/print.tsx";
import { essential } from "../preflight/gate.ts";
import { PreflightPanel } from "../preflight/PreflightPanel.tsx";
import type { PreflightIssue } from "../preflight/types.ts";
import { usePreflight } from "../preflight/usePreflight.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented, Toggle } from "../ui/Fields.tsx";
import { useEditorValue } from "../useEditor.ts";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

/**
 * Save as PDF, or print: which pages, and whether the speaker notes come with them. "Save PDF" writes the file itself, one
 * slide to a page and nothing else. "Print…" opens the browser's print dialog: for paper, for handouts with notes, or for a
 * PDF whose text stays text.
 */
export function ExportDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  const [steps, setSteps] = useState<PrintOptions["steps"]>(DEFAULT_PRINT.steps);
  const [notes, setNotes] = useState(DEFAULT_PRINT.notes);
  const deck = useEditorValue(session, (state) => state.deck);
  const found = usePreflight(session, "pdf");
  const missing = found.report ? essential(found.report) : null;
  const print = () => {
    onClose();
    ui.actions.print?.({ steps, notes });
  };
  const save = () => {
    onClose();
    ui.actions.pdf?.({ steps });
  };
  const show = (issue: PreflightIssue): void => {
    if (issue.slide) session.goTo(issue.slide);
    if (issue.slide && issue.element) session.select([issue.element]);
    onClose();
  };
  return (
    <Dialog
      title="Print or save as PDF"
      width={560}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton onClick={print} disabled={ui.actions.print === undefined}>
            Print…
          </TextButton>
          <TextButton primary onClick={save} data-autofocus="" disabled={notes || ui.actions.pdf === undefined}>
            Save PDF
          </TextButton>
        </>
      }
    >
      <div className="ks-dg-form">
        <div className="ks-dg-field">
          <span className="ks-dg-label">Pages</span>
          <Segmented<PrintOptions["steps"]>
            label="Pages"
            value={steps}
            options={[
              { value: "final", label: "Each slide once", title: "Each slide once, as it ends" },
              { value: "each", label: "Every step", title: "A page for every step of a slide that has steps" },
            ]}
            onPick={setSteps}
          />
        </div>
        <Toggle label="Speaker notes under each slide (handout)" on={notes} onChange={setNotes} />
        <p className="ks-sp-hint">Save PDF makes one full page for each slide. For notes under the slides, use Print… and choose “Save as PDF”. Hidden slides are left out.</p>
        {missing && missing.errors.length > 0 ? <PreflightPanel deck={deck} report={missing} checking={false} onShow={show} /> : null}
      </div>
    </Dialog>
  );
}
