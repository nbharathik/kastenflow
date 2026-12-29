// Which project the keys are on, and where it is drawn: in a list, on a card or on the timeline.

/** The element of a project where the hand is, else in the list. */
export function elementOf(root: HTMLElement | null, folder: string): HTMLElement | null {
  const where = `:is([data-row="${CSS.escape(folder)}"], [data-card="${CSS.escape(folder)}"])`;
  const section = document.activeElement?.closest("[data-section]");
  return section?.querySelector<HTMLElement>(where) ?? root?.querySelector<HTMLElement>(`[data-section="projects"] ${where}`) ?? null;
}

/** The project the keys are on: the card with the focus, or the current row of the list that has it, else of the page's own. */
export function currentIn(root: HTMLElement): string | null {
  const focus = document.activeElement;
  const card = focus?.closest<HTMLElement>("[data-card]");
  if (card && root.contains(card)) return card.dataset.card ?? null;
  const list = focus?.closest("[data-list-keys]") ?? root.querySelector('[data-section="projects"] [data-list-keys]');
  const row = root.contains(list) ? list?.getAttribute("aria-activedescendant") : null;
  return row ? (document.getElementById(row)?.dataset.row ?? null) : null;
}
