// "See the change": one entry of the history over the review, drawn as the
// History view draws it. Opening a page from it closes it.

import "../review/review.css";

import { CommitFiles } from "../review/CommitRow";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { useWorkspace } from "../workspace/store";
import type { ReviewRow } from "./rows";

export function ChangeDialog({ row, onClose }: { row: ReviewRow & { commit: string }; onClose(): void }) {
  const place = useWorkspace.getState().place;
  return (
    <Modal label={`The change to ${row.title}`} onClose={onClose} className="ui-dialog kasten-review-change">
      <h2 className="ui-dialog-title">{row.title}</h2>
      {/* A page named in the change opens under the dialog: then it has done its work. */}
      <div className="ui-dialog-body" onClick={() => useWorkspace.getState().place !== place && onClose()}>
        <CommitFiles id={row.commit} className="space-y-2" />
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={onClose}>Close</Button>
      </footer>
    </Modal>
  );
}
