import { useState } from "react";

import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { validTitle } from "../diagrams/names";
import { renameBoard, saveTemplate } from "./actions";
import { useRenameBoard } from "./rename-request";

/** Asks for a whiteboard's new title, or a template's. Mounted once, in the shell, while a request is open. */
export default function RenameBoard() {
  const request = useRenameBoard((s) => s.request);
  return request && <Ask key={request.path} {...request} onClose={useRenameBoard.getState().close} />;
}

function Ask({ path, title, template = false, onClose }: { path: string; title: string; template?: boolean; onClose: () => void }) {
  const [text, setText] = useState(title);
  const ok = validTitle(text);
  const name = template ? "Save as a template" : "Rename whiteboard";
  return (
    <Modal label={name} onClose={onClose} className="w-[min(420px,92vw)] p-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!ok) return;
          onClose();
          void (template ? saveTemplate(path, text) : renameBoard(path, text));
        }}
      >
        <h2 className="text-16 font-semibold">{name}</h2>
        {template && <p className="mt-1 text-13 text-muted">New whiteboards can start from a copy of this one.</p>}
        <label className="mt-3 block text-13 text-muted">
          Title
          <input
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            onFocus={(event) => event.target.select()}
            className="mt-1 h-9 w-full rounded-lg border border-line-strong bg-canvas px-2.5 text-14 text-ink outline-none focus:border-accent/60"
          />
        </label>
        {!ok && text !== "" && <p className="mt-1 text-12 text-danger">A title needs some text and no [ ] or | characters.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={!ok}>
            {template ? "Save" : "Rename"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
