import type { Element } from "@kasten-slides/wasm";
import { type JSX, useEffect, useMemo, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { selectedElements } from "../session/scope.ts";
import { type ReviewRow, applyReview, reviewElement } from "../sources/review.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { type Piece, readable, readableElement, wordDiff } from "./diff.ts";
import { blockNow, isBlock, updateOperations } from "./update.ts";
import "./from-page.css";

function Side({ label, pieces, mark: Mark }: { label: string; pieces: readonly Piece[]; mark: "ins" | "del" }): JSX.Element {
  return (
    <section className="ks-pc-side" aria-label={label}>
      <h3>{label}</h3>
      <div className="ks-pc-text" tabIndex={0}>
        {pieces.map((piece, i) => (piece.changed ? <Mark key={i}>{piece.text}</Mark> : piece.text))}
      </div>
    </section>
  );
}

/** What was taken from a page, beside what the page says now, with the words that changed marked. Update brings the slide up to date as one step of undo. */
export function PageChangesDialog({ session, onClose }: DialogProps): JSX.Element {
  // What was selected when it was opened: the dialog is about that, whatever is selected behind it.
  const [{ slide, element }] = useState(() => ({ slide: session.state.slideId, element: selectedElements(session.state)[0] as Element | undefined }));
  const [row, setRow] = useState<ReviewRow | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    if (!element?.source) setRow(null);
    else
      reviewElement(session, slide, element).then(
        (found) => live && setRow(found),
        (error: unknown) => {
          if (!live) return;
          session.host.notify?.(error instanceof Error ? error.message : "The page could not be read.", "failed");
          onClose();
        },
      );
    return () => {
      live = false;
    };
  }, [session, slide, element, onClose]);

  const sides = useMemo(() => {
    if (!row || row.state === "missing" || !element) return null;
    return wordDiff(element.source?.markdown ? readable(element.source.markdown) : readableElement(element), readable(row.markdown));
  }, [row, element]);

  const settle = async (update: boolean): Promise<void> => {
    if (!row || busy) return;
    setBusy(true);
    try {
      const now = update && element && isBlock(element) ? await blockNow(session, element) : null;
      if (now && element) {
        const operations = await updateOperations(session, slide, element.id, now);
        const done = operations.length > 0 ? session.run(() => session.core.applyBatch(operations)) : undefined;
        if (operations.length === 0) session.host.notify?.("This could not be updated. Drag it from the page again.", "failed");
        else if (done) session.host.notify?.("Updated from the page.");
      } else {
        applyReview(session, [{ ...row, state: "edited" }], new Set(update ? [row.key] : []));
        if (update) session.host.notify?.("Updated from the page.");
      }
      onClose();
    } catch (error) {
      session.host.notify?.(error instanceof Error ? error.message : "The page could not be read.", "failed");
      setBusy(false);
    }
  };

  const page = row?.pageTitle ?? element?.source?.title ?? "the page";
  const same = sides !== null && [...sides.before, ...sides.after].every((piece) => !piece.changed);
  return (
    <Dialog
      // Drawn again once the page is read, so that Enter is on the button that then stands there.
      key={row === undefined ? "reading" : "read"}
      title="Compare with page"
      width={760}
      onClose={onClose}
      footer={
        sides ? (
          <>
            <TextButton disabled={busy} onClick={() => void settle(false)}>
              Keep as it is
            </TextButton>
            <TextButton primary disabled={busy} onClick={() => void settle(true)} data-autofocus="">
              Update
            </TextButton>
          </>
        ) : (
          <TextButton onClick={onClose} data-autofocus="">
            Close
          </TextButton>
        )
      }
    >
      {row === undefined ? <p className="ks-pc-note">Reading the page…</p> : null}
      {row === null ? <p className="ks-pc-note">The page still says the same.</p> : null}
      {row?.state === "missing" ? <p className="ks-pc-note">{row.reason} The slide stays as it is.</p> : null}
      {row?.state === "edited" ? <p className="ks-pc-note is-told">{row.block ? "You changed this on the slide. An update takes the page's words where the page changed." : "You changed this on the slide. An update replaces what you wrote."}</p> : null}
      {row?.unsure && sides ? <p className="ks-pc-note is-told">If you changed this on the slide, an update replaces what you wrote.</p> : null}
      {same ? <p className="ks-pc-note">The words are the same. Only how they are set changed.</p> : null}
      {sides ? (
        <div className="ks-pc-sides">
          <Side label={element?.source?.markdown ? "When it was put here" : "On the slide"} pieces={sides.before} mark="del" />
          <Side label={`Now in ${page}`} pieces={sides.after} mark="ins" />
        </div>
      ) : null}
    </Dialog>
  );
}
