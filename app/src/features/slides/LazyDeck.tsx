import { readyLazy } from "../../lib/ready-lazy";

/** The editor loads when the first deck is opened, or before that in idle time (`preload.ts`). */
export const { View: LazyDeck, load: loadDeck } = readyLazy(() => import("./DeckView").then((m) => m.DeckView));
