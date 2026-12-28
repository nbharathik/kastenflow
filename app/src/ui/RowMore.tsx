// The "…" of a row: everything that can be done with it, in its list's own menu
// (`onMenu`), the same one a right-click and the menu key open. It is the last
// of a row's buttons, so it stands at the same place in every list.

import { IconButton } from "./Button";
import { useRowList } from "./RowList";

export function RowMore({ id, title }: { id: string; title: string }) {
  const keys = useRowList()?.keys;
  return (
    <IconButton
      icon="more"
      size="sm"
      label={`More for ${title}`}
      title="More"
      aria-haspopup="menu"
      onClick={(event) => {
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        keys?.options.onMenu?.(id, { x: left, y: bottom + 4 });
      }}
    />
  );
}
