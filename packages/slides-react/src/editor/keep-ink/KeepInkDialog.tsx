import { type JSX, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { inkOf, keepInk } from "./keep-ink.ts";
import "../dialogs/dialogs.css";

/** After a talk with ink on its slides: keep it on them, or let it go. */
export function KeepInkDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  // Held here: the window may ask about another talk later.
  const [drawn] = useState(() => inkOf(ui) ?? new Map());
  const [failed, setFailed] = useState<string | null>(null);
  const keep = (): void => {
    void keepInk(session, drawn).then(onClose, (error: unknown) => setFailed(error instanceof Error ? error.message : String(error)));
  };
  return (
    <Dialog
      title="Keep what you drew?"
      width={420}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Let it go</TextButton>
          <TextButton primary onClick={keep} data-autofocus="">
            Put it on the slides
          </TextButton>
        </>
      }
    >
      <p className="ks-dg-note">{`You drew on ${drawn.size === 1 ? "one slide" : `${drawn.size} slides`} in the talk. Kept, each drawing is a picture over its slide, and Undo takes it off again.`}</p>
      {failed ? (
        <p className="ks-dg-note" role="alert">
          The drawing could not be kept: {failed}
        </p>
      ) : null}
    </Dialog>
  );
}
