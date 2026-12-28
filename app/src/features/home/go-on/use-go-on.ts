// The cards of "Go on with", live: from what was worked on, the lists of the
// vault and the places decks and PDFs keep themselves.

import { useEffect, useMemo, useState } from "react";

import { daysInWords } from "../../../lib/dates";
import { useKeptList } from "../../../lib/kept-list";
import { setCapped } from "../../../lib/lru";
import { useClock } from "../../../lib/use-today";
import { useBoards } from "../../boards/store";
import { useDiagrams } from "../../diagrams/store";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { leftAt as slideLeftAt } from "../../slides/deck-ui";
import { useDecks } from "../../slides/store";
import { lastPlace } from "../../sources/reader/reading-place";
import { useSources } from "../../sources/store";
import { startOf } from "../../workspace/names";
import { carryTo } from "../../workspace/page/carry";
import { pageFor } from "../../workspace/page/open-page";
import { useWorkspace, type OpenHow } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { useWorked, worked } from "../../workspace/worked";
import { goOnCards, nextLine, readCard, type GoOnCard } from "./model";

const pathOf = (card: GoOnCard) => card.path;
const KEPT = { name: "go-on", idOf: pathOf, read: readCard };

/** Until the lists of a vault are read, the cards are those of the last time. */
export function useGoOn(): readonly GoOnCard[] {
  const vault = useWorkspace((s) => s.client?.label ?? null);
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const opened = useWorkspace((s) => s.recent);
  const list = useWorked((s) => s.list);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const boardsRead = useBoards((s) => s.loaded);
  const decksRead = useDecks((s) => s.loaded || s.failed !== null);
  const read = boardsRead && decksRead;
  const pdfs = useSources((s) => s.list);
  // What is too long ago goes as the day goes on.
  const hour = useClock((now) => Math.floor(now.getTime() / 3_600_000), 600_000);

  const hasPdf = list.some((one) => one.path.endsWith(".pdf"));
  useEffect(() => {
    if (hasPdf && ready && useSources.getState().list === null) void useSources.getState().loadList();
  }, [hasPdf, ready]);

  const cards = useMemo(() => {
    if (!ready || !read) return null;
    return goOnCards(list, opened, { notes, boards, decks, diagrams, pdfs, slideOf: (deck) => slideLeftAt(deck)?.at ?? null, pageOf: lastPlace }, (hour + 1) * 3_600_000);
  }, [ready, read, list, opened, notes, boards, decks, diagrams, pdfs, hour]);
  const kept = useKeptList(cards, { ...KEPT, vault });
  return kept.items;
}

/** The "Next:" lines of pages, by path and the state of the file. */
const nexts = new Map<string, string | null>();

/** What the page of a card says comes next, once it was read; null for none. */
export function useNextLine(card: GoOnCard): string | null {
  const client = useWorkspace((s) => s.client);
  const key = `${card.path}\n${card.modified}`;
  const [, drawn] = useState(0);
  const wanted = card.kind === "page" && !nexts.has(key);
  useEffect(() => {
    if (!wanted || !client) return;
    let gone = false;
    client.read(card.path).then(
      (file) => {
        setCapped(nexts, key, nextLine(splitFrontmatter(file.text).body), 60);
        if (!gone) drawn((n) => n + 1);
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [wanted, client, card.path, key]);
  return nexts.get(key) ?? null;
}

/** The words of the line a page was left at, else what it begins with. */
export function useLastLine(card: GoOnCard): string | null {
  const line = useWorked((s) => s.list.find((one) => one.path === card.path)?.place?.line);
  const excerpt = useWorkspace((s) => (card.kind === "page" && !line ? startOf(noteAt(s.notes, card.path)).trim() : null));
  return (card.kind === "page" && (line ? daysInWords(line) : excerpt)) || null;
}

/** Opens a card's thing at the place it was left. A deck, a PDF and a whiteboard go there by themselves. */
export function goOn(card: GoOnCard, how: OpenHow): void {
  const place = worked().find((one) => one.path === card.path)?.place;
  // A page that is open somewhere already stands where it is.
  if (card.kind === "page" && place && !pageFor(card.path)) carryTo(card.path, { ...place, focused: place.caret !== null });
  useWorkspace.getState().openPath(card.path, how);
}
