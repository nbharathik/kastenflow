import { type JSX, useState } from "react";

import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Toggle } from "../ui/Fields.tsx";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

/**
 * Save the deck as one web page. The speaker notes stay out of the file unless this is
 * turned on: a page that is handed on is for an audience, and anyone can read what is in it.
 */
export function WebDialog({ ui, onClose }: DialogProps): JSX.Element {
  const [notes, setNotes] = useState(false);
  const save = () => {
    onClose();
    ui.actions.exportAs?.("html", { notes });
  };
  return (
    <Dialog
      title="Save as a web page"
      width={440}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary onClick={save} data-autofocus="" disabled={ui.actions.exportAs === undefined}>
            Save
          </TextButton>
        </>
      }
    >
      <div className="ks-dg-form">
        <Toggle label="Speaker notes in the page" on={notes} onChange={setNotes} />
        <p className="ks-sp-hint">The page shows the slides and works offline. With the notes in, anyone who has the file can read them.</p>
      </div>
    </Dialog>
  );
}
