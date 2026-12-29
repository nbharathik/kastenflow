// Words in a button that change for a moment ("Copy" to "Copied", "Save" to
// "Saving…"): the button keeps the width of the longest, so nothing beside it
// moves. `room` is the longest; it takes its room and is neither seen nor read.

import "./kit.css";

import type { ReactNode } from "react";

export const Words = ({ room, children }: { room: string; children: ReactNode }) => (
  <span className="ui-words" data-room={room}>
    {children}
  </span>
);
