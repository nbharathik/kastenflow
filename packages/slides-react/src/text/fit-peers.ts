// Texts of a slide that belong together (the two columns of a comparison, the entries of a timeline)
// are set at one size: when one of them has to shrink, the others shrink with it. Each says how far its
// own words have to go, and all are drawn at the least of these.

import type { Element, Theme } from "@kasten-slides/wasm";

/** What the texts of one slide need, kept by the slide while it is shown. */
export class FitPeers {
  private readonly needs = new Map<string, Map<object, number>>();
  private readonly listeners = new Set<() => void>();

  /** Says that `who`, one of the texts of `group`, needs `scale`; nothing when it is gone. */
  say(group: string, who: object, scale: number | undefined): void {
    const before = this.least(group);
    const members = this.needs.get(group) ?? new Map<object, number>();
    this.needs.set(group, members);
    if (scale === undefined) members.delete(who);
    else members.set(who, scale);
    if (this.least(group) !== before) for (const listener of this.listeners) listener();
  }

  /** The scale the texts of `group` are drawn at. */
  least(group: string): number {
    let least = 1;
    for (const scale of this.needs.get(group)?.values() ?? []) least = Math.min(least, scale);
    return least;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

/** The slots that come in twos: `body` and `body2`, `label` and `label2`. */
const PAIRED = /^(body|label)\d*$/;

/**
 * The group a text shrinks with, if any: the columns of a layout, or the texts of a ready-made part, which name the
 * style they are set in. Only in the designs made for it, so that a deck of an older one keeps its look. The same rule
 * as the engine's `peer_group`.
 */
export function peerGroup(theme: Theme, element: Extract<Element, { type: "text" }>): string | undefined {
  if (theme.parts !== "calm" || element.text.fit !== "shrink") return undefined;
  if (element.placeholder != null) {
    const slot = PAIRED.exec(element.placeholder)?.[1];
    return slot ? `slot:${slot}` : undefined;
  }
  const style = element.text.paragraphs[0]?.style;
  return style ? `style:${style}` : undefined;
}
