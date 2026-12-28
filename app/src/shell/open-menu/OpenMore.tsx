// The "…" of something that stands on its own, outside a list (a card or a pin on Home): the Open menu, the same one a
// right-click shows. In a list the row's "…" is `ui/RowMore.tsx`.

import { IconButton } from "../../ui/Button";
import type { MenuItem } from "../Menu";
import { showOpenMenu, type OpenTarget } from ".";

export function OpenMore({ target, title, more }: { target: OpenTarget; title: string; more?: () => readonly MenuItem[] }) {
  return (
    <IconButton
      icon="more"
      size="sm"
      label={`More for ${title}`}
      title="More"
      aria-haspopup="menu"
      onClick={(event) => {
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        showOpenMenu({ clientX: left, clientY: bottom + 4, preventDefault() {} }, target, more?.());
      }}
    />
  );
}
