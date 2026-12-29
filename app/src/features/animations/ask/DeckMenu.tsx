// "Put on a slide": the decks to choose from. The animation becomes a new slide at the end of the one that is picked.

import { useEffect } from "react";

import { Menu, type MenuEntry } from "../../../shell/Menu";
import { useDecks } from "../../slides/store";

export function DeckMenu({ disabled = false, small = false, onPick }: { disabled?: boolean; small?: boolean; onPick(deck: { path: string; title: string }): void }) {
  const decks = useDecks((s) => s.list);
  const loaded = useDecks((s) => s.loaded);
  useEffect(() => {
    if (!loaded) void useDecks.getState().load();
  }, [loaded]);
  const items: MenuEntry[] = decks.length
    ? [{ heading: "On a new slide at the end of" }, ...decks.map((deck) => ({ id: deck.path, label: deck.title, title: deck.title, onSelect: () => onPick(deck) }))]
    : [{ label: "No presentations yet", disabled: true, onSelect: () => {} }];
  return (
    <Menu label="Put on a slide" items={disabled ? [] : items} buttonClass={small ? "ui-btn is-sm" : "ui-btn"}>
      Put on a slide
    </Menu>
  );
}
