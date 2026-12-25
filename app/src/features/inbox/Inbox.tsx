import { useEffect, useMemo, useState } from "react";

import { dayFrom } from "../../lib/dates";
import { loadMovePicker } from "../../shell/move-picker";
import { useWorkspace } from "../workspace/store";
import { inboxCards } from "../workspace/tree";
import { Capture } from "../workspace/views/Capture";
import { usePlaceState } from "../workspace/place-state";
import { CaptureList } from "./CaptureList";
import { deferredFrom, queueOf } from "./queue";
import { capturedWords, useNewFromPhone } from "./from-phone";
import { FIRST, Triage, type Spot } from "./Triage";
import { Icon } from "../../ui/Icon";
import { ViewFrame } from "../../ui/ViewFrame";

/** The Inbox: quick notes by the day they were caught, newest first.
 * Each can be tagged, put on a
 * board, moved, made a page or marked done; Triage takes the notes one at
 * a time (`triage` opens it at once, as the palette's "Sort the Inbox" does). */
export function Inbox({ triage: start = false }: { triage?: boolean }) {
  const notes = useWorkspace((s) => s.notes);
  const today = dayFrom(0);
  const cards = inboxCards(notes);
  // The cards triage goes through: the Inbox and unfiled captures, less those put off.
  const queue = useMemo(() => queueOf(notes, today), [notes, today]);
  const later = useMemo(() => deferredFrom(notes, today).length, [notes, today]);
  // Back from a card opened in triage is triage again, at that card.
  const [triage, setTriage] = usePlaceState("triage", start);
  const kept = usePlaceState<Spot>("triage card", FIRST);
  const fromPhone = useNewFromPhone(cards);
  // Going to the Inbox, or to its triage, from elsewhere in the window follows the place; starting and stopping triage is the Inbox's own,
  // and is not forgotten when its tab is hidden and shown again.
  const [place, setPlace] = useState(start);
  if (place !== start) {
    setPlace(start);
    setTriage(start);
  }

  // M is the key pressed most here: its picker is fetched before it is asked for.
  useEffect(() => {
    const load = () => void loadMovePicker().catch(() => {});
    if (triage) return load();
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [triage]);

  return (
    <ViewFrame width="page" className="pb-24">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-28 font-bold tracking-tight">
          <Icon name="inbox" className="mr-2.5 inline size-[26px] align-[-4px] text-muted" />
          Inbox
        </h1>
        {queue.length > 0 && !triage && (
          <button
            type="button"
            onClick={() => {
              kept[1](FIRST);
              setTriage(true);
            }}
            className="rounded-lg bg-accent px-3 py-1.5 text-13 font-medium text-on-accent shadow-card transition hover:brightness-110"
            title="Sort the Inbox: one note at a time, with keys"
          >
            Sort the inbox ({queue.length})
          </button>
        )}
      </div>
      <p className="mt-1 text-14 text-muted">
        Quick notes land here. Then give each a home: a project, a board, a tag, or the trash when it is done.
        {later > 0 && !triage ? ` ${later} put off until later.` : ""}
      </p>
      {triage ? (
        <Triage cards={queue} onExit={() => setTriage(false)} kept={kept} />
      ) : (
        <>
          <Capture autoFocus />
          {fromPhone > 0 && <p className="-mb-4 mt-6 px-1 text-13 text-muted">{capturedWords(fromPhone)}</p>}
          <CaptureList cards={cards} />
        </>
      )}
    </ViewFrame>
  );
}
