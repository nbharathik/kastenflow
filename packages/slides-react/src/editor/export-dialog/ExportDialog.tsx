import { type JSX, type KeyboardEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { type ExportChoices, type ExportKind, KINDS, askedKind, forgetAsked, keepChoices, pagesFor, readChoices } from "./choices.ts";
import { useVoiced } from "../../voice/useVoiced.ts";
import { ExportOptions } from "./ExportOptions.tsx";
import { ExportPreview } from "./ExportPreview.tsx";
import "../dialogs/dialogs.css";
import "./export-dialog.css";

/** The kinds of file, one of which is chosen; the arrow keys go through them. */
function Kinds({ kind, onPick }: { kind: ExportKind; onPick(kind: ExportKind): void }): JSX.Element {
  const list = useRef<HTMLDivElement>(null);
  const turn = (event: KeyboardEvent): void => {
    const by = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (by === 0) return;
    event.preventDefault();
    const next = (KINDS.findIndex((one) => one.kind === kind) + by + KINDS.length) % KINDS.length;
    onPick((KINDS[next] ?? KINDS[0]!).kind);
    list.current?.querySelectorAll<HTMLElement>("button")[next]?.focus();
  };
  return (
    <div ref={list} className="ks-xp-kinds" role="radiogroup" aria-label="Save as" onKeyDown={turn}>
      {KINDS.map((one) => (
        <button key={one.kind} type="button" role="radio" aria-checked={one.kind === kind} tabIndex={one.kind === kind ? 0 : -1} className={`ks-xp-kind${one.kind === kind ? " is-on" : ""}`} onClick={() => onPick(one.kind)}>
          <Icon name={one.icon} size={16} />
          {one.label}
        </button>
      ))}
    </div>
  );
}

/** How far the file is, and the way to stop it. */
function Making({ doing, done, total }: { doing: string; done: number; total: number }): JSX.Element {
  return (
    <div className="ks-xp-making">
      <span>{total > 0 ? `${doing}, ${done} of ${total}` : doing}</span>
      <span className="ks-xp-bar" role="progressbar" aria-label={doing} aria-valuemin={0} aria-valuemax={total || undefined} aria-valuenow={total > 0 ? done : undefined}>
        <span style={{ transform: `scaleX(${total > 0 ? done / total : 0.04})` }} />
      </span>
    </div>
  );
}

/**
 * Export: what the deck is saved as, with a picture of what comes out, and the choices of that kind. What was chosen is there the next
 * time. While the file is made the dialog says how far it is; closed, it goes on, and the top bar says it.
 */
export function ExportDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  const deck = useEditorValue(session, (state) => state.deck);
  const [choices, setChoices] = useState<ExportChoices>(() => {
    const kept = readChoices();
    return { ...kept, kind: askedKind(ui) ?? kept.kind };
  });
  const [started, setStarted] = useState(false);
  const making = useSyncExternalStore(ui.exporting.subscribe, ui.exporting.getSnapshot);
  const { kind } = choices;
  const voiced = useVoiced(session.host.voice, deck);
  const outline = useCallback(() => session.core.outline(), [session]);
  const imageUrl = useCallback((path: string) => session.host.imageUrl(path), [session]);
  useEffect(() => () => forgetAsked(ui), [ui]);
  // The file is there, or was stopped: the notice says which.
  useEffect(() => {
    if (started && !making) onClose();
  }, [started, making, onClose]);

  const { actions } = ui;
  const can = kind === "print" ? actions.print : kind === "pdf" || kind === "handout" ? actions.pdf : kind === "png" ? actions.png : actions.exportAs;
  const make = (): void => {
    keepChoices(choices);
    if (kind === "print") {
      // The system's window opens over the app, not over a dialog.
      onClose();
      return actions.print?.(pagesFor(choices.print.sheet, choices.print.steps));
    }
    if (kind === "pdf") actions.pdf?.({ steps: choices.pdf.steps, notes: false });
    else if (kind === "handout") actions.pdf?.(pagesFor(choices.handout.sheet));
    else if (kind === "png") actions.png?.(choices.png);
    else actions.exportAs?.(kind, kind === "pptx" ? choices.pptx : kind === "html" ? choices.html : undefined);
    setStarted(true);
  };
  const about = KINDS.find((one) => one.kind === kind);
  const hidden = deck.slides.filter((slide) => slide.hidden).length;
  return (
    <Dialog
      title="Export"
      width={760}
      onClose={onClose}
      footer={
        making && started ? (
          <>
            <TextButton onClick={onClose}>Go on working</TextButton>
            <TextButton onClick={() => making.cancel?.()} disabled={!making.cancel} data-autofocus="">
              Cancel the export
            </TextButton>
          </>
        ) : (
          <>
            <TextButton onClick={onClose}>Cancel</TextButton>
            <TextButton primary onClick={make} data-autofocus="" disabled={can === undefined}>
              {kind === "print" ? "Print…" : "Export"}
            </TextButton>
          </>
        )
      }
    >
      {making && started ? (
        <Making {...making} />
      ) : (
        <div className="ks-xp">
          <Kinds kind={kind} onPick={(next) => setChoices({ ...choices, kind: next })} />
          <div className="ks-xp-side">
            <ExportPreview key={kind} deck={deck} kind={kind} choices={choices} current={session.state.slideId} imageUrl={imageUrl} outline={outline} />
            <p className="ks-dg-note">
              {about?.about}
              {hidden > 0 && kind !== "pptx" && kind !== "markdown" ? ` ${hidden === 1 ? "One hidden slide is" : `${hidden} hidden slides are`} left out.` : ""}
            </p>
            <div className="ks-dg-form">
              <ExportOptions deck={deck} kind={kind} choices={choices} voiced={voiced} onChange={setChoices} />
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
