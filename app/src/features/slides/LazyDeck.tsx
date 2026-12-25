import { lazyNow } from "../../lib/lazy-now";

/** The editor and the slide engine load when the first deck is opened, or before that in a quiet moment. */
export const LazyDeck = lazyNow(() => import("./DeckView").then((m) => m.DeckView));
