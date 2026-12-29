import type { DeckInfo } from "../../../lib/vault/types";
import { CardPicture } from "./CardPicture";

/**
 * The slide a deck was left at, as the cards show it, `width` pixels wide, with its number and how many there are ("14 of 32") at its foot.
 * It is a picture only: what a press on it does belongs to whatever it stands in, which opens the deck with `continueDeck`.
 */
export function DeckPicture({ info, width }: { info: DeckInfo; width: number }) {
  return (
    <span className="sh-left" style={{ width, height: Math.round((width * 9) / 16) }}>
      <CardPicture info={info} numbered />
    </span>
  );
}
