import type { DeckInfo } from "../../../lib/vault/types";
import { howFrom, useWorkspace } from "../../workspace/store";
import { openDeckAt } from "./open-at";
import { putAway } from "./put-away";
import type { Waiting } from "./waiting";

/** What waits on the deck, in one line: a press goes to it, "Put away" lets it be. */
export function WaitingLine({ info, waiting }: { info: DeckInfo; waiting: Waiting }) {
  return (
    <>
      <button
        type="button"
        className="sh-waits"
        onClick={(event) => (waiting.kind === "proposals" ? useWorkspace.getState().go({ view: "review" }, howFrom(event)) : openDeckAt(info.path, waiting.slide ?? null, howFrom(event)))}
      >
        {waiting.text}
      </button>
      <button type="button" className="sh-away" aria-label={`Put away: ${waiting.text}`} onClick={() => putAway(info.path, waiting.kind, waiting.ids)}>
        Put away
      </button>
    </>
  );
}
