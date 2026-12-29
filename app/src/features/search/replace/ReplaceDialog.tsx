// "Replace in many pages…" over the window, from the palette, its key or the search view.

import type { ReplaceScope } from "../../../lib/vault/replace-types";
import { Modal } from "../../../ui/Modal";
import { ReplacePanel } from "./ReplacePanel";

export default function ReplaceDialog({ scope, query = "", onClose }: { scope: ReplaceScope; query?: string; onClose(): void }) {
  return (
    <Modal label="Replace in many pages" onClose={onClose} className="ui-dialog kasten-replace-dialog">
      <h2 className="ui-dialog-title">Replace in many pages</h2>
      <ReplacePanel query={query} scope={scope} onClose={onClose} />
    </Modal>
  );
}
