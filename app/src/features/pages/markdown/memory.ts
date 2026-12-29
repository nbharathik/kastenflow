// What the saves of one open note read and wrote for its longest blocks, kept
// for the next save. A long block that is not as it was in the file (two lists
// that now stand next to each other, a list just pasted) is written and checked
// at every save, though the person types somewhere else by now.

import { remembering } from "./recent";

/** Shorter ones are quick enough, and would take the place of the long. */
const LONG = 4_000;
const KEPT = 8;

export class SaveMemory<N> {
  private context: string | null = null;
  private reads: ((markdown: string) => N[]) | null = null;
  private writes: { from: unknown; nodes: readonly N[]; made: unknown }[] = [];

  /** `parse` as it reads with `context`, which it does not do twice for the same long text. */
  reading(context: string, parse: (markdown: string) => N[]): (markdown: string) => N[] {
    if (this.reads === null || this.context !== context) {
      this.reads = remembering(KEPT, parse);
      this.writes = [];
      this.context = context;
    }
    const reads = this.reads;
    return (markdown) => (markdown.length < LONG ? parse(markdown) : reads(markdown));
  }

  /** What `make` writes for `nodes` in place of `from`, the source they had. Kept when it is long, for the very same nodes. */
  writing<T extends { text: string }>(from: unknown, nodes: readonly N[], make: () => T): T {
    const known = this.writes.find((one) => one.from === from && one.nodes.length === nodes.length && one.nodes.every((node, i) => node === nodes[i]));
    if (known) return known.made as T;
    const made = make();
    if (made.text.length >= LONG) this.writes = [{ from, nodes, made }, ...this.writes].slice(0, KEPT);
    return made;
  }
}
