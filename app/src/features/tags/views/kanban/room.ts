// The room a carried card finds: in the column it is over, a place as tall as
// the card where the view's order puts it, with the cards below moved aside;
// in the column it left, the others close up. Only `translate` changes, on the
// elements themselves, so nothing is drawn again while a card is carried. Let
// go, the board draws what is already seen, and nothing glides twice.

/** Between two cards (board.css). */
const GAP = 8;

let settling = false;
/** Set while the board takes the shape the drag has already shown. */
export const isSettling = (): boolean => settling;

export function whileSettling(change: () => void): void {
  settling = true;
  try {
    change();
  } finally {
    settling = false;
  }
}

/** A long column (board.css) is not moved card by card, which would touch hundreds: it is laid out once with the room in it. */
const isLong = (list: Element) => list.classList.contains("is-long");

const cardIn = (slot: Element) => slot.querySelector<HTMLElement>("[data-card]");

/** Where `el` stands in what scrolls. Where the others glide this is not where it is seen, but where it is going. */
const topIn = (list: HTMLElement, el: HTMLElement) => (isLong(list) ? el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop : el.offsetTop);

function shift(slots: readonly HTMLElement[], by: number): () => void {
  for (const slot of slots) slot.style.translate = `0 ${by}px`;
  return () => slots.forEach((slot) => (slot.style.translate = ""));
}

/** Closes the place `card` was lifted from; returns what opens it again. */
export function closeUp(card: HTMLElement): () => void {
  const slot = card.closest<HTMLElement>(".kasten-kanban-slot");
  const list = slot?.parentElement;
  if (!slot || !list) return () => {};
  if (isLong(list)) {
    slot.style.display = "none";
    return () => void (slot.style.display = "");
  }
  const all = [...list.children] as HTMLElement[];
  const back = shift(all.slice(all.indexOf(slot) + 1), -(card.offsetHeight + GAP));
  card.dataset.away = "";
  return () => {
    back();
    delete card.dataset.away;
  };
}

/** Opens a place `height` tall in `list`, above the card `before` or under the last one; returns what closes it. */
export function openRoom(list: HTMLElement, before: string | null, height: number): () => void {
  // The words in an empty column make way for it, where they stand.
  const words = list.querySelector<HTMLElement>(".kasten-kanban-empty");
  const all = ([...list.children] as HTMLElement[]).filter((el) => el !== words);
  const at = before === null ? -1 : all.findIndex((slot) => cardIn(slot)?.dataset.card === before);
  // More that is not a card stands under them, and stays there.
  const foot = all.findIndex((slot) => cardIn(slot) === null);
  const from = at >= 0 ? at : foot >= 0 ? foot : all.length;
  const next = all[from] && (cardIn(all[from]) ?? all[from]);
  const last = all[from - 1] && cardIn(all[from - 1]!);
  const room = document.createElement("li");
  room.className = "kasten-kanban-room";
  room.setAttribute("aria-hidden", "true");
  room.style.height = `${height}px`;
  room.style.top = `${next ? topIn(list, next) : last ? topIn(list, last) + last.offsetHeight + GAP : 2}px`;
  const spread = isLong(list) ? all[from] : undefined;
  if (spread) spread.style.marginTop = `${(Number.parseFloat(getComputedStyle(spread).marginTop) || 0) + height + GAP}px`;
  const back = spread ? () => void (spread.style.marginTop = "") : shift(all.slice(from), height + GAP);
  // The column grows once, so that its last cards stay in reach.
  const under = Number.parseFloat(getComputedStyle(list).paddingBottom) || 0;
  if (!spread) list.style.paddingBottom = `${under + (words ? Math.max(0, height - words.offsetHeight) : height + GAP)}px`;
  list.append(room);
  return () => {
    back();
    list.style.paddingBottom = "";
    room.remove();
  };
}
