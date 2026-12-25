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
  const place = new Map(order.map((id, at) => [id, at]));
  const out = nodes.slice();
  for (const node of back.toSorted((a, b) => place.get(a.id)! - place.get(b.id)!)) {
    const there = new Map(out.map((n, at) => [n.id, at]));
    let at = place.get(node.id)! - 1;
    while (at >= 0 && !there.has(order[at]!)) at--;
    out.splice(at < 0 ? 0 : there.get(order[at]!)! + 1, 0, node);
  }
  return out;
}
