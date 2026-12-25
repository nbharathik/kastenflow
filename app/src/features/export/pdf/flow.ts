// Where the sheets of paper end. The browser lays a page out as one long strip; here the strip is cut into sheets, never through a
// line, a picture or a row. Pure numbers: what stands on the strip is carried along unread.

/** A part of the strip that is never cut: a line of text, a picture, a table's row. */
export interface Piece<T> {
  top: number;
  bottom: number;
  items: T[];
  /** It stays on the same sheet as what follows it: a heading, the first line of a paragraph. */
  keep: boolean;
  blocks: Set<number>;
  table: Table<T> | null;
  /** Columns side by side, each cut for itself. */
  parts: Flow<T>[] | null;
  /** Where it came to stand, counted down through all sheets without their margins, and how much smaller it was made to fit one. */
  y: number;
  end: number;
  scale: number;
}

export interface Table<T> {
  head: Piece<T> | null;
}

/** A ground or a border around pieces. It goes on over the end of a sheet. */
export interface Frame<T> {
  top: number;
  bottom: number;
  item: T;
  from: number;
  to: number;
}

export interface Slice {
  sheet: number;
  top: number;
  bottom: number;
  first: boolean;
  last: boolean;
}

export interface Repeat<T> {
  head: Piece<T>;
  y: number;
}

const LEAST = 0.01;

export class Flow<T> {
  pieces: Piece<T>[] = [];
  frames: Frame<T>[] = [];

  add(top: number, bottom: number, items: T[], { keep = false, block = 0, table = null as Table<T> | null, head = false, parts = null as Flow<T>[] | null } = {}): void {
    const piece: Piece<T> = { top, bottom: Math.max(top, bottom), items, keep, blocks: new Set(block ? [block] : []), table, parts, y: 0, end: 0, scale: 1 };
    if (table && head) table.head = piece;
    this.pieces.push(piece);
  }

  frame(top: number, bottom: number, item: T): void {
    this.frames.push({ top, bottom, item, from: 0, to: 0 });
  }

  /** Puts everything that stands on the same line together, and the frames around what is in them. */
  settle(): void {
    const loose = (frame: Frame<T>) => !this.pieces.some((p) => p.bottom > frame.top - LEAST && p.top < frame.bottom + LEAST);
    // A frame around nothing (a rule, an empty box) is a piece of its own.
    for (const frame of this.frames) if (loose(frame)) this.add(frame.top, frame.bottom, []);
    this.pieces.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
    const lines: Piece<T>[] = [];
    for (const piece of this.pieces) {
      const line = lines.at(-1);
      const over = line ? line.bottom - piece.top : 0;
      // Lines set close together may touch; that does not make them one.
      if (line && !line.parts && !piece.parts && over > Math.max(LEAST, 0.35 * Math.min(line.bottom - line.top, piece.bottom - piece.top))) {
        line.bottom = Math.max(line.bottom, piece.bottom);
        line.items.push(...piece.items);
        line.keep ||= piece.keep;
        for (const block of piece.blocks) line.blocks.add(block);
        if (piece.table && !line.table) line.table = piece.table;
        if (piece.table?.head === piece) piece.table.head = line;
      } else lines.push(piece);
    }
    this.pieces = lines;
    // Not one line alone of a paragraph, at the foot of a sheet or at the head of the next.
    const byBlock = new Map<number, Piece<T>[]>();
    for (const line of lines) for (const block of line.blocks) byBlock.set(block, [...(byBlock.get(block) ?? []), line]);
    for (const own of byBlock.values()) if (own.length > 1) own[0]!.keep = own.at(-2)!.keep = true;
    for (const frame of this.frames) {
      frame.from = Math.max(0, lines.findIndex((p) => p.bottom > frame.top + LEAST || (p.top >= frame.top - LEAST && p.bottom >= frame.top)));
      let to = lines.length - 1;
      while (to > frame.from && lines[to]!.top > frame.bottom - LEAST) to--;
      frame.to = to;
    }
    // The space inside a frame goes with the line it is beside.
    for (const frame of this.frames) {
      const [first, last] = [lines[frame.from], lines[frame.to]];
      if (first && first.top < frame.bottom) first.top = Math.min(first.top, frame.top);
      if (last && last.bottom > frame.top) last.bottom = Math.max(last.bottom, frame.bottom);
    }
    for (const line of lines) for (const part of line.parts ?? []) part.settle();
  }
}

/** How much has to fit below a piece's top so that it need not go to the next sheet. */
function need<T>(pieces: readonly Piece<T>[], from: number): number {
  let to = from;
  while (to + 1 < pieces.length && pieces[to]!.keep && to - from < 12) to++;
  const last = pieces[to]!;
  const own = last.parts ? Math.max(0, ...last.parts.map((part) => (part.pieces.length > 0 ? part.pieces[0]!.top - last.top + need(part.pieces, 0) : 0))) : last.bottom - last.top;
  return last.top + own - pieces[from]!.top;
}

/** Gives every piece its place on sheets `height` high, from the top of the first. Answers with where the last one ends, and the heads of tables that are repeated. */
export function place<T>(flow: Flow<T>, height: number): { end: number; repeats: Repeat<T>[] } {
  const repeats: Repeat<T>[] = [];
  const sheetOf = (y: number) => Math.max(0, Math.floor((y + LEAST) / height));
  const endSheet = (y: number) => Math.max(0, Math.floor((y - LEAST) / height));

  const run = ({ pieces }: Flow<T>, shift: number, before: number): { shift: number; end: number } => {
    let end = before;
    pieces.forEach((piece, i) => {
      let y = piece.top + shift;
      let sheet = sheetOf(y);
      const newSheet = () => sheet > endSheet(end) || end <= 0;
      // The space between two blocks is left out where a sheet begins.
      if (newSheet()) y = sheet * height;
      const table = piece.table?.head && piece.table.head !== piece ? piece.table : null;
      const headHeight = table && table === pieces[i - 1]?.table ? table.head!.bottom - table.head!.top : 0;
      const wanted = need(pieces, i);
      const own = piece.parts ? Math.min(wanted, height) : piece.bottom - piece.top;
      const room = (sheet + 1) * height - y + LEAST;
      if (y > sheet * height + LEAST && ((wanted > room && wanted <= height) || own > room)) {
        sheet++;
        y = sheet * height;
      }
      let free = height;
      if (headHeight > 0 && headHeight < height / 3 && end > 0 && newSheet()) {
        repeats.push({ head: table!.head!, y: sheet * height });
        y = sheet * height + headHeight;
        free -= headHeight;
      }
      piece.y = y;
      if (piece.parts) {
        const runs = piece.parts.filter((part) => part.pieces.length > 0).map((part) => ({ ...run(part, y - piece.top, end), bottom: part.pieces.at(-1)!.bottom }));
        const natural = Math.max(piece.top, ...runs.map((r) => r.bottom));
        const placed = Math.max(y, ...runs.map((r) => r.end));
        piece.end = Math.min(placed + Math.max(0, piece.bottom - natural), (endSheet(Math.max(placed, LEAST * 2)) + 1) * height);
      } else {
        const tall = piece.bottom - piece.top;
        piece.scale = tall > free + LEAST ? free / tall : 1;
        piece.end = y + tall * piece.scale;
      }
      end = Math.max(piece.end, LEAST);
      shift = piece.end - piece.bottom;
    });
    return { shift, end };
  };
  return { end: run(flow, 0, 0).end, repeats };
}

/** Where a height of the strip came to stand. */
export function placed<T>(flow: Flow<T>, y: number): number {
  const piece = flow.pieces.find((p) => p.bottom > y) ?? flow.pieces.at(-1);
  return piece ? piece.y + Math.max(0, Math.min(y, piece.bottom) - piece.top) * piece.scale : 0;
}

/** The lowest end of what stands on each sheet. */
function ends<T>(pieces: readonly Piece<T>[], height: number, into = new Map<number, number>()): Map<number, number> {
  for (const piece of pieces) {
    if (piece.parts) for (const part of piece.parts) ends(part.pieces, height, into);
    else {
      const sheet = Math.max(0, Math.floor((piece.end - LEAST) / height));
      into.set(sheet, Math.max(into.get(sheet) ?? 0, piece.end));
    }
  }
  return into;
}

/** The parts of a frame, one for each sheet it is on. */
export function slices<T>(flow: Flow<T>, frame: Frame<T>, height: number): Slice[] {
  const [first, last] = [flow.pieces[frame.from], flow.pieces[frame.to]];
  if (!first || !last) return [];
  const top = first.y + Math.max(0, frame.top - first.top) * first.scale;
  const bottom = last.end - Math.max(0, last.bottom - frame.bottom) * last.scale;
  const [from, to] = [Math.max(0, Math.floor((top + LEAST) / height)), Math.max(0, Math.floor((bottom - LEAST) / height))];
  if (to <= from) return [{ sheet: from, top, bottom, first: true, last: true }];
  const low = ends(flow.pieces.slice(frame.from, frame.to + 1), height);
  const out: Slice[] = [];
  for (let sheet = from; sheet <= to; sheet++) {
    const end = sheet === to ? bottom : (low.get(sheet) ?? sheet * height);
    out.push({ sheet, top: sheet === from ? top : sheet * height, bottom: end, first: sheet === from, last: sheet === to });
  }
  return out;
}
