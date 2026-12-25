// "Replace in many pages…" over the window, from the palette or its key.

import type { ReplaceScope } from "../../../lib/vault/replace-types";
import { Modal } from "../../../ui/Modal";
import { useReplaceMany } from "./replace-state";
import { ReplacePanel } from "./ReplacePanel";

export default function ReplaceDialog({ scope }: { scope: ReplaceScope }) {
  const close = useReplaceMany((s) => s.close);
  return (
    <Modal label="Replace in many pages" onClose={close} className="ui-dialog kasten-replace-dialog">
      <h2 className="ui-dialog-title">Replace in many pages</h2>
      <ReplacePanel query="" scope={scope} onClose={close} />
    </Modal>
  );
}
