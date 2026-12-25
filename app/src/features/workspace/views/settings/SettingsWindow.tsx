// The Settings window: a large dialog over the dimmed app, which stays as it
// was behind it. It closes with Escape, the ✕, a press outside, or when
// something in it opens a page.

import { useEffect } from "react";

import { ConfirmDialog } from "../../../../ui/ConfirmDialog";
import { Modal } from "../../../../ui/Modal";
import { useWorkspace } from "../../store";
import { currentTab } from "../../tabs";
import { leave, useDrafts } from "./drafts";
import { closeSettings } from "./jump";
import { Settings } from "./Settings";

/** A number typed a moment ago is saved as its box is left, which closing the window does too. */
function close(): void {
  leave(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    closeSettings();
  });
}

export function SettingsWindow() {
  const asked = useDrafts((s) => s.asked);
  // A page opened from here (or from a notice) is meant to be seen. A page that only moved is not one that was opened.
  useEffect(() => {
    return useWorkspace.subscribe(({ layout }, before) => {
      if (layout === before.layout) return;
      const [now, was] = [currentTab(layout), currentTab(before.layout)];
      if ((now.id !== was.id || now.back.length > was.back.length) && useDrafts.getState().count === 0) closeSettings();
    });
  }, []);
  useEffect(() => {
    return () => useDrafts.setState({ asked: null });
  }, []);
  const stay = () => useDrafts.setState({ asked: null });
  return (
    <>
      <Modal label="Settings" onClose={close} className="kasten-set-window">
        <Settings onClose={close} />
      </Modal>
      {asked && (
        <ConfirmDialog
          alert
          title="Leave without saving?"
          confirm="Leave"
          onClose={stay}
          onConfirm={() => {
            stay();
            asked();
          }}
        >
          <p>What you typed here is not saved yet. Leaving forgets it.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
