// About how long the talk is, at the foot of the list of slides: from the last rehearsal, or from the words of the notes. A press opens
// the rehearsals, where a new one starts.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useDeferredValue, useMemo } from "react";

import { aboutHowLong } from "../../present/talk-pace.ts";
import { useLastRun } from "../../present/useLastRun.ts";
import { rehearsalsOf } from "../rehearsal-host.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";

export function TalkLength({ session, ui, deck }: { session: EditorSession; ui: EditorUi; deck: Deck }): JSX.Element | null {
  const calm = useDeferredValue(deck);
  // Read again when the dialog of rehearsals closes, and with the slides after a show: a run may have been kept or taken away.
  const lastRun = useLastRun(calm, rehearsalsOf(session.host), ui.state.dialog === "rehearsals");
  const about = useMemo(() => aboutHowLong(calm, lastRun), [calm, lastRun]);
  if (!about || ui.actions.present === undefined) return null;
  const words = `About ${about.minutes} ${about.minutes === 1 ? "minute" : "minutes"}`;
  return (
    <button type="button" className="ks-fs-length" data-tip={about.rehearsed ? "By the last rehearsal" : "By the words of your notes"} aria-label={`${words}, ${about.rehearsed ? "by the last rehearsal" : "by your notes"}. Open the rehearsals`} onClick={() => ui.openDialog("rehearsals")}>
      <Icon name="clock" size={14} />
      {words}
    </button>
  );
}
