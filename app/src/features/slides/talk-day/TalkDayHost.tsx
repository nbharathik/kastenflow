import { lazy, Suspense } from "react";

import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { useTalkRequest } from "./ask";
import { useFirstHost } from "./use-host";

const TalkDayDialog = lazy(() => import("./TalkDayDialog"));

export interface KeepsGiven {
  /** Keeps the slides as they were given. */
  keepGiven?(client: VaultClient, deck: DeckInfo, name?: string): Promise<void>;
  /** The kept ones of a deck. */
  givenVersions?(client: VaultClient, deck: DeckInfo): Promise<readonly { id: string }[]>;
}

/** The window for the day of a talk, when it is asked for. */
export function TalkDayHost(keeps: KeepsGiven) {
  const request = useTalkRequest((s) => s.request);
  const first = useFirstHost();
  return request && first ? (
    <Suspense fallback={null}>
      <TalkDayDialog key={`${request.what}:${request.deck.path}`} request={request} {...keeps} />
    </Suspense>
  ) : null;
}
