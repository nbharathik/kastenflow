// Steps that did not work, of one kind, as one small quiet line: what could
// not be done, and how many more like it. The chat goes on from most of them
// by itself, so nothing here is red; a press opens each with its whole reason.

import { useState } from "react";

import { Icon } from "../../../ui/Icon";
import { summaryOf, type ToolPart } from "./step-words";

/** "Could not check “Talk”: There is no such slide": what, then why. A title may hold a colon of its own. */
const WHAT_AND_WHY = /^((?:[^“:]|“[^”]*”)+): (.+)$/s;

export function FailedSteps({ parts }: { parts: readonly ToolPart[] }) {
  const [open, setOpen] = useState(false);
  const first = summaryOf(parts[0]!);
  const [, what = first, why = ""] = WHAT_AND_WHY.exec(first) ?? [];
  return (
    <div className="kasten-chat-missed">
      <button type="button" className="kasten-chat-missed-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="kasten-chat-tool-icon" aria-hidden="true">
          <Icon name="alert" className="size-3.5" />
        </span>
        <span className="kasten-chat-missed-words">
          {what}
          {parts.length > 1 ? ` and ${parts.length - 1} more` : why && <span className="kasten-chat-tool-note">: {why}</span>}
        </span>
      </button>
      {open && (
        <ul className="kasten-chat-missed-list">
          {parts.map((part, at) => (
            // By place: some servers give the same id to more than one call.
            <li key={at}>{summaryOf(part)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
