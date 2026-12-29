// The picture of a thing in a project: a deck's first slide, a whiteboard in
// small, a diagram. Loaded with the first card that has one.

import { fileUrl } from "../../../../../lib/vault/file-url";
import type { BoardInfo, DeckInfo } from "../../../../../lib/vault/types";
import { Icon } from "../../../../../ui/Icon";
import { BoardThumb } from "../../../../boards/BoardThumb";
import { usePreview } from "../../../../boards/previews";
import { useBoards } from "../../../../boards/store";
import { DiagramImage } from "../../../../diagrams/DiagramImage";
import { coverBackground } from "../../../../pages/page/covers";
import { DeckThumb } from "../../../../slides/DeckThumb";
import { useDeckPreview } from "../../../../slides/previews";
import { useDecks } from "../../../../slides/store";

function Board({ info }: { info: BoardInfo }) {
  return <BoardThumb board={usePreview(info)} />;
}
function Slide({ info }: { info: DeckInfo }) {
  return <DeckThumb deck={useDeckPreview(info)} frame="fill" />;
}

export default function Picture({ kind, path, cover }: { kind: string; path: string; cover: string | null }) {
  const board = useBoards((s) => (kind === "board" ? s.list.find((b) => b.path === path) : undefined));
  const deck = useDecks((s) => (kind === "deck" ? s.list.find((d) => d.path === path) : undefined));
  if (board) return <Board info={board} />;
  if (deck) return <Slide info={deck} />;
  if (kind === "diagram") return <DiagramImage path={path} alt="" fallback={<Icon name="diagram" className="size-4 text-muted" />} />;
  const background = cover && coverBackground(cover, (src) => fileUrl(src) ?? src);
  return background ? <span className="kasten-pcard-cover" style={{ background }} /> : null;
}
