// What a link to a place inside the vault reads as when its address is pasted
// into a page: the heading it goes to, else the name of the page, whiteboard,
// deck or file. An address of nothing the vault has keeps no name.

import { parseKastenLink } from "../../../lib/kasten-links";
import { boardTitle, useBoards } from "../../boards/store";
import { deckTitle, useDecks } from "../../slides/store";
import { titleOf } from "../names";
import { useWorkspace } from "../store";

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function placeName(href: string): string | null {
  const link = parseKastenLink(href);
  switch (link?.kind) {
    case "note": {
      const note = useWorkspace.getState().notes.find((n) => n.id === link.id);
      return note ? (link.heading ?? titleOf(note)) : null;
    }
    case "board":
      return boardTitle(useBoards.getState().list, link.path);
    case "deck":
      return deckTitle(useDecks.getState().list, link.ref);
    case "pdf":
      return `${fileName(link.path)}, page ${link.page}`;
    default:
      return null;
  }
}
