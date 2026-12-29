// The picture on a card of "Go on with": the slide a deck was left at, and a
// whiteboard in miniature.

import { useBoards } from "../../boards/store";
import { BoardThumb } from "../../boards/BoardThumb";
import { usePreview } from "../../boards/previews";
import { DeckThumb } from "../../slides/DeckThumb";
import { useDeckPreview } from "../../slides/previews";
import { useDecks } from "../../slides/store";
import type { BoardInfo, DeckInfo } from "../../../lib/vault/types";
import type { GoOnCard } from "./model";

export function Picture({ card }: { card: GoOnCard }) {
  const deck = useDecks((s) => s.list.find((d) => d.path === card.path));
  const board = useBoards((s) => s.list.find((b) => b.path === card.path));
  if (deck) return <Slide deck={deck} index={card.slide ?? 0} />;
  return board ? <Board board={board} /> : null;
}

function Slide({ deck, index }: { deck: DeckInfo; index: number }) {
  return <DeckThumb deck={useDeckPreview(deck)} index={index} frame="fill" />;
}

function Board({ board }: { board: BoardInfo }) {
  return <BoardThumb board={usePreview(board)} />;
}
