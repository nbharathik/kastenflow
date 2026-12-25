// What a board's view can be told, as small functions from one view to the
// next, for the bar's "More" menu and the columns' own menu. A setting at its
// default is left out of the file.

import type { PropDef, TagSchema, TagView } from "../../../../lib/vault/types";
import type { CardPreview } from "../shown";

export { colorDef, withColorBy } from "./model";

/** The selects a board can be grouped or coloured by. */
export const selectsOf = (schema: TagSchema | null): PropDef[] => (schema?.properties ?? []).filter((p) => p.type === "select");

/** The view with a column for each option of `key`. */
export const withGroupBy = (view: TagView, key: string): TagView => ({ ...view, group_by: key });

/** Whether columns without a card are left out. */
export const hidesEmpty = (view: TagView): boolean => view.hide_empty === true;

export function withHideEmpty(view: TagView, on: boolean): TagView {
  const next: TagView = { ...view };
  delete next.hide_empty;
  return on ? { ...next, hide_empty: true } : next;
}

/** What a board's card has above its title. Nothing unless the view says so, where a gallery shows the cover. */
export const boardPreview = (view: TagView): CardPreview => (view.card_preview === "cover" || view.card_preview === "text" ? view.card_preview : "none");

export function withBoardPreview(view: TagView, preview: CardPreview): TagView {
  const next: TagView = { ...view };
  delete next.card_preview;
  return preview === "none" ? next : { ...next, card_preview: preview };
}
