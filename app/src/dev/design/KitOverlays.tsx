import { useState } from "react";

import { Button, IconButton } from "../../ui/Button";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { Modal } from "../../ui/Modal";
import { ResizeHandle } from "../../ui/ResizeHandle";

/** The parts of the kit that open, drag or show on hover: dialogs, the resize handle and tooltips. */
export function KitOverlays() {
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState<"plain" | "danger" | null>(null);
  const [width, setWidth] = useState(160);
  return (
    <>
      <h3>Modal and ConfirmDialog</h3>
      <div className="design-row">
        <Button onClick={() => setModal(true)}>Open a Modal</Button>
        <Button onClick={() => setConfirm("plain")}>Open a ConfirmDialog</Button>
        <Button tone="danger" onClick={() => setConfirm("danger")}>
          Open a danger ConfirmDialog
        </Button>
      </div>
      {modal && (
        <Modal label="A modal" className="ui-dialog" onClose={() => setModal(false)}>
          <h2 className="ui-dialog-title">A modal</h2>
          <div className="ui-dialog-body">Escape or a press outside closes it, and Tab stays inside.</div>
          <footer className="ui-dialog-foot">
            <Button tone="primary" onClick={() => setModal(false)}>
              Done
            </Button>
          </footer>
        </Modal>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm === "danger" ? "Empty the trash?" : "Move the note?"}
          confirm={confirm === "danger" ? "Empty trash" : "Move"}
          danger={confirm === "danger"}
          onConfirm={() => setConfirm(null)}
          onClose={() => setConfirm(null)}
        >
          {confirm === "danger" ? "Everything in the trash is removed for good." : "The note goes to the other folder."}
        </ConfirmDialog>
      )}
      <h3>ResizeHandle, in a small box (drag, or focus it and use the arrow keys)</h3>
      <div className="design-resize">
        <div className="design-panel" style={{ width }}>
          <ResizeHandle label="Panel width" edge="right" width={width} min={96} max={480} initial={160} onChange={setWidth} onCommit={setWidth} />
        </div>
      </div>
      <h3>Tooltips (hover or focus; the title is the tip)</h3>
      <div className="design-row">
        <Button title="Create a note (Ctrl+N)">With a shortcut</Button>
        <Button title="A plain tooltip">Plain</Button>
        <IconButton icon="settings" label="Settings" />
        <IconButton icon="search" label="Search" title="Search (Ctrl+K)" />
      </div>
    </>
  );
}
