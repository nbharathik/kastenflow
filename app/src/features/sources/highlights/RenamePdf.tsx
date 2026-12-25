// Another title for a PDF. The dialog can be asked for from the shelf, a
// group's header and the reader, so it stands by itself in the window.

import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";

import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { sourceTitle, useSources } from "../store";

interface Props {
  path: string;
  onClose(): void;
}

export function RenamePdf({ path, onClose }: Props) {
  const was = sourceTitle(useSources.getState().list, path);
  const [title, setTitle] = useState(was);
  const [busy, setBusy] = useState(false);
  const wanted = title.trim();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || wanted === "") return;
    if (wanted === was) return onClose();
    setBusy(true);
    // A refusal is said in a notice, and what was typed stays.
    if (await useSources.getState().rename(path, wanted)) onClose();
    else setBusy(false);
  };
  return (
    <Modal label="Rename the PDF" onClose={onClose} className="ui-dialog w-[min(100%,440px)]">
      <form onSubmit={(event) => void save(event)}>
        <h2 className="ui-dialog-title">Rename the PDF</h2>
        <div className="ui-dialog-body">
          <input autoFocus className="ui-field w-full" aria-label="Title" value={title} spellCheck={false} autoComplete="off" disabled={busy} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setTitle(event.target.value)} />
          <p className="mt-2 text-12 text-muted">Its file, its highlights and the links to it follow.</p>
        </div>
        <footer className="ui-dialog-foot">
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" type="submit" disabled={busy || wanted === ""}>
            Rename
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

export function openRenamePdf(path: string): void {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const close = () => {
    root.unmount();
    host.remove();
  };
  root.render(<RenamePdf path={path} onClose={close} />);
}
