// Bringing something to the top of the column it is in, and scrolling nothing
// else: `scrollIntoView` moves everything around the column too.

/** Scrolls `column` so that `el` stands `room` pixels under its top edge. */
export function scrollToTop(el: Element, column: Element, room = 0): void {
  column.scrollTop += el.getBoundingClientRect().top - column.getBoundingClientRect().top - room;
}
