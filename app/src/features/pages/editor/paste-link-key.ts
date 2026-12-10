// The addresses pasted as links, kept where they are as the page is edited, so the menu that opened under each can still find it.
// Each paste has its own place, so a second address pasted while the title of the first is still being read does not lose the first.

import { PluginKey } from "@milkdown/kit/prose/state";

/** An address just pasted as a link, which the menu may turn into a titled one. */
export interface PastedLink {
  /** Told apart so a later paste, or an edit, is not mistaken for this one. */
  id: number;
  from: number;
  to: number;
  url: string;
}

/** Every pasted address that is still there as it was pasted, by id. */
export type PastedLinks = ReadonlyMap<number, PastedLink>;

/** What a transaction says about them: one more (its place is in the document the transaction makes), or one done with. */
export type PastedMeta = { add: PastedLink } | { forget: number };

export const pastedKey = new PluginKey<PastedLinks>("KASTEN_PASTED_LINK");
