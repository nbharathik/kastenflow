// The question before quitting or restarting with something not saved: what it
// is, and the ways on. Trying again comes first; Escape stays.

import { useId } from "react";

import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { goAnyway, stay, tryAgain, useLeaving } from "./leaving";
import { notSavedWords } from "./not-saved";

export function LeaveQuestion() {
  const id = useId();
  const asked = useLeaving((s) => s.asked);
  if (!asked) return null;
  const { then, trying, tries } = asked;
  const { files, kept } = asked.written;
  const title = files.length > 0 ? notSavedWords(files) : "Something is still being saved";
  return (
    <Modal labelledBy={`${id}-title`} role="alertdialog" describedBy={id} onClose={stay} className="ui-dialog w-[min(100%,440px)]">
      <h2 id={`${id}-title`} className="ui-dialog-title">
        {title}
      </h2>
      <div id={id} className="ui-dialog-body">
        {files.length > 2 && (
          <ul className="list-disc pl-5">
            {files.map((file) => (
              <li key={file.path}>{file.title.trim() || "Untitled"}</li>
            ))}
          </ul>
        )}
        {files.length === 0 ? (
          <p>If you {then} now, it may not be finished.</p>
        ) : kept ? (
          <p>If you {then} now, the words are kept on this computer, and KastenFlow offers them when it next opens.</p>
        ) : (
          <p>There is no room to keep the words on this computer either. Copy them somewhere else before you {then}, or they are gone.</p>
        )}
        <p>Check that the vault’s folder is there and that the disk is not full, then try again.</p>
        {/* Its line is always there, so that the buttons stay under the pointer while it is tried again. */}
        <p role="status" className="min-h-5">{trying ? "Saving…" : tries > 0 ? "It still could not be saved." : ""}</p>
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={stay}>Stay here</Button>
        <Button tone={kept ? "secondary" : "danger"} onClick={goAnyway}>
          {files.length === 0 ? `${then === "quit" ? "Quit" : "Restart"} now` : kept ? `Keep the words and ${then}` : `${then === "quit" ? "Quit" : "Restart"} without them`}
        </Button>
        <Button tone="primary" autoFocus aria-disabled={trying} onClick={() => void tryAgain()}>
          Try again
        </Button>
      </footer>
    </Modal>
  );
}
