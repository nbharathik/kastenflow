// "Leave without saving?", asked when a press would take away a form that has
// something typed in it.

import { useEffect } from "react";

import { ConfirmDialog } from "../../../../ui/ConfirmDialog";
import { useDrafts } from "./leaving";

const stay = () => useDrafts.setState({ asked: null });

export function LeaveForm() {
  const asked = useDrafts((s) => s.asked);
  // A question that was not answered goes with the window.
  useEffect(() => {
    return () => stay();
  }, []);
  if (!asked) return null;
  return (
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
  );
}
