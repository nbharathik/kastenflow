// Shared types and parsing helpers for the lossless Markdown layer.

/** A top-level block in the source, as the editor's own tokenizer sees it. */
export interface BlockRange {
  start: number;
  end: number;
  /** A definition other blocks depend on (link reference, footnote). */
  context?: boolean;
}

/** A block of a page read in one go, with what the editor shows for it. */
export interface ReadBlock<N> extends BlockRange {
  nodes: N[];
}

/** What the lossless layer needs from an editor. `N` is its top-level node type. */
export interface MarkdownCodec<N> {
  blockRanges(markdown: string): BlockRange[];
  /** The blocks of a whole page and their nodes, read together: the text is taken apart once. Without it, `blockRanges`
   * and `parse` do the same in two goes. Optional. */
  read?(markdown: string): ReadBlock<N>[];
  parse(markdown: string): N[];
  serialize(nodes: N[]): string;
  eq(a: N, b: N): boolean;
  /** Node type name, used to check structure after a reload. */
  typeOf(node: N): string;
  /** Whether the node writes no Markdown at all, like the empty paragraph an
   * editor adds to a document that would otherwise be empty. Defaults to
   * serializing it. */
  isBlank?(node: N): boolean;
  /** Whether an empty line after the node ends it, whatever comes next, or before `next` when that is given (its text begins at the start
   * of its line): then the two never run into each other, and a long one (a table, a list) need not be read again with every change
   * beside it. Optional. */
  ends?(node: N, next?: N): boolean;
  /** Whether the node is a long one that ends at the empty line after it, worth writing by itself. Optional. */
  long?(node: N): boolean;
  /** Whether what the serializer writes for the node is sure to read back as it: a long one is then not read to find out. Optional. */
  sure?(node: N): boolean;
  /** What the node holds (its words, pictures, links to pages), to tell one block from another. Optional. */
  contentOf?(node: N): string;
  /** Offered what the serializer wrote for some nodes, and `parse` to read it with. Returns a text that reads back as the same blocks,
   * also those that stand in others; null when there is nothing in them to look at, or no such text. Optional. */
  holding?(nodes: readonly N[], written: string, parse: (markdown: string) => N[]): string | null;
  /** Offered a block the editor changed. Returns what `written` says in the old source's own bytes, once it has
   * read that back and found it says the same; else null to keep the serializer's. Optional. */
  refine?(change: Change<N>): string | null;
}

/** A block the editor changed, all lines ended by `\n`. */
export interface Change<N> {
  source: string;
  /** What the source showed, and the block or blocks that stand there now. */
  was: readonly N[];
  now: readonly N[];
  /** The text the serializer writes for them. */
  written(): string;
  /** Reads Markdown as the page does, with the note's definitions beside it. */
  parse(markdown: string): N[];
}

export interface Unit<N> {
  /** Whitespace between the previous block and this one. */
  gap: string;
  /** The block's exact source. */
  src: string;
  /** What the editor shows for it; empty for blocks it cannot display. */
  nodes: N[];
  /** The large paste it came with (arrivals.ts); none for a block of the note as it was opened. */
  from?: object;
  /** It goes on with the block before it: more items of a list that is still being pasted. */
  joins?: boolean;
}

export interface Snapshot<N> {
  readonly units: readonly Unit<N>[];
  readonly tail: string;
  readonly eol: "\n" | "\r\n";
  /** The note's definitions (link references, footnotes), for parsing blocks. */
  readonly context: string;
}

export function isBlank<N>(codec: MarkdownCodec<N>, node: N): boolean {
  return codec.isBlank ? codec.isBlank(node) : codec.serialize([node]).trim() === "";
}

/** A block the editor cannot parse is kept verbatim and shown as nothing,
 * rather than being lost. */
function safeParse<N>(codec: MarkdownCodec<N>, src: string): N[] {
  try {
    return codec.parse(src);
  } catch {
    return [];
  }
}

/** The nodes a block shows, without filler an editor adds to an empty parse. */
export function parseVisible<N>(codec: MarkdownCodec<N>, src: string): N[] {
  return safeParse(codec, src).filter((n) => !isBlank(codec, n));
}

/** Parses a block with the note's definitions appended, so reference links and
 * footnotes resolve. If the appended text changes the block's structure (an
 * unclosed fence swallows it), the block is parsed alone instead. */
export function contextualParser<N>(codec: MarkdownCodec<N>, context: string): (src: string) => N[] {
  if (context === "") return (src) => parseVisible(codec, src);
  // Read only when a block needs it: most saves write blocks with no reference in them.
  let contextCount: number | null = null;
  return (src) => {
    const alone = parseVisible(codec, src);
    // A reference link (`[text][ref]`, `[ref]`) or a footnote (`[^1]`) always has a `[`: a block without one
    // reads the same with the definitions beside it, so it is not parsed a second time.
    if (!src.includes("[")) return alone;
    contextCount ??= parseVisible(codec, context).length;
    const all = parseVisible(codec, `${src}\n\n${context}`);
    const nodes = all.slice(0, all.length - contextCount);
    const sameShape = nodes.length === alone.length && nodes.every((n, i) => codec.typeOf(n) === codec.typeOf(alone[i]!));
    return sameShape ? nodes : alone;
  };
}

export function detectEol(text: string): "\n" | "\r\n" {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  return crlf > lf ? "\r\n" : "\n";
}
