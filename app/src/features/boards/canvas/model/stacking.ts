// What lies on top of what, as the core has it
// (crates/kasten-core/src/board/stacking.rs): a board's list of nodes is its
// stacking, lowest first, with sections before what lies in them.

interface Item {
  id: string;
}

/** `nodes` with those named moved to the front or the back of their sort, or in the order named, in the places they have. */
export function stacked<T extends Item>(nodes: readonly T[], ids: readonly string[], to: "front" | "back" | "order", isSection: (node: T) => boolean): T[] {
  const named = new Set(ids);
  if (to === "order") {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const wanted = [...named].flatMap((id) => byId.get(id) ?? []);
    let next = 0;
    return nodes.map((n) => (named.has(n.id) ? wanted[next++]! : n));
  }
  const moving = nodes.filter((n) => named.has(n.id));
  const rest = nodes.filter((n) => !named.has(n.id));
  const others = moving.filter((n) => !isSection(n));
  const firstCard = rest.findIndex((n) => !isSection(n));
  rest.splice(to === "front" || firstCard < 0 ? rest.length : firstCard, 0, ...others);
  rest.splice(to === "front" ? rest.findLastIndex(isSection) + 1 : 0, 0, ...moving.filter(isSection));
  return rest;
}

/** `nodes` with `back` put back where `order`, the ids of the list they were taken from, had them: each right after the nearest one
 * before it that is still there. */
export function putInOrder<T extends Item>(nodes: readonly T[], back: readonly T[], order: readonly string[]): T[] {
  const again = new Map(back.map((n) => [n.id, n]));
  const there = new Set(nodes.map((n) => n.id));
  /** What goes right after each that is still there; under null, what goes first. */
  const after = new Map<string | null, T[]>();
  let last: string | null = null;
  for (const id of order) {
    const node = again.get(id);
    if (node) after.set(last, [...(after.get(last) ?? []), node]);
    else if (there.has(id)) last = id;
  }
  return [...(after.get(null) ?? []), ...nodes.flatMap((n) => [n, ...(after.get(n.id) ?? [])])];
}
