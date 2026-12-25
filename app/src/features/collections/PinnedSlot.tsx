// Where Home and a project's overview show their pinned collections. This
// file is all they load at first: the cards, which run the collections, load
// only once something is pinned there.


import { lazyNow } from "../../lib/lazy-now";
import { pinnedIn, usePins, type PinScope } from "./pins";

const Cards = lazyNow(() => import("./Pinned").then((m) => m.PinnedCollections));

export function PinnedSlot({ scope }: { scope: PinScope }) {
  const any = usePins((s) => pinnedIn(s.pins, scope).length > 0);
  return any ? (
    <Cards scope={scope} />
  ) : null;
}
