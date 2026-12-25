// One line under "Go on with": the tabs of the last sitting, opened together again.

import { useState } from "react";

import { relativeTime } from "../../../lib/dates";
import { useTabFace } from "../../../shell/tab-face";
import { Icon } from "../../../ui/Icon";
import { earlierTabs } from "../../workspace/earlier";
import { resumeSet } from "../../workspace/workspaces";

/** Named before "and N more". */
const NAMED = 3;

export function OpenAgain() {
  // As Home is drawn: it does not change under the hand.
  const [last] = useState(() => earlierTabs().find(({ set }) => worth(set.tabs).length > 1) ?? null);
  const faceOf = useTabFace();
  if (!last) return null;
  const names = worth(last.set.tabs).map((tab) => faceOf(tab.place).title);
  const rest = names.length - NAMED;
  return (
    <button type="button" data-rove="" className="kasten-part-row text-muted" title={names.join("\n")} onClick={() => resumeSet(last.set)}>
      <Icon name="history" className="size-4" />
      <span className="kasten-part-row-text">
        Open again: {names.slice(0, NAMED).join(", ")}
        {rest > 0 && ` and ${rest} more`}
      </span>
      <span className="kasten-goon-when">{relativeTime(last.when)}</span>
    </button>
  );
}

/** Home itself is no reason to open a sitting again. */
const worth = <T extends { place: { view: string } }>(tabs: readonly T[]): T[] => tabs.filter((tab) => tab.place.view !== "home");
