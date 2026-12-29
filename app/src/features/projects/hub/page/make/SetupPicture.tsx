// What a setup brings, drawn small. The app's own have pictures of their own;
// a person's shows a sheet for each thing in it.

/** [x, y, width, height, darker] on a sheet of 120 by 64. */
type Bar = readonly [number, number, number, number, boolean?];
const lines = (x: number, y: number, widths: readonly number[], step = 7): Bar[] => widths.map((w, i) => [x, y + i * step, w, 3]);
const ticks = (x: number, y: number, widths: readonly number[], step = 10): Bar[] => widths.flatMap((w, i): Bar[] => [[x, y + i * step, 5, 5, true], [x + 9, y + 1 + i * step, w, 3]]);

const PICTURES: Record<string, readonly Bar[]> = {
  empty: [[14, 14, 34, 4, true]],
  // A title and columns of text.
  writing: [[30, 10, 60, 5, true], [42, 19, 36, 3], ...lines(14, 30, [42, 42, 38, 42]), ...lines(64, 30, [42, 36, 42, 24])],
  // Questions beside a map of what was read.
  research: [...lines(12, 14, [34, 28, 34, 22, 30, 16]), [66, 10, 20, 10, true], [94, 24, 18, 10], [60, 32, 18, 10], [86, 44, 20, 10, true], [80, 20, 2, 12], [90, 34, 2, 10]],
  // A slide, and what is said to it.
  presentation: [[14, 10, 62, 38], [20, 17, 34, 5, true], [84, 12, 24, 3], [84, 19, 20, 3], [84, 26, 24, 3], [84, 33, 14, 3], [14, 53, 14, 5], [32, 53, 14, 5], [50, 53, 14, 5]],
  // The weeks as a table, and what is to hand in.
  course: [[12, 10, 60, 6, true], ...[20, 30, 40, 50].flatMap((y): Bar[] => [[12, y, 10, 5], [25, y, 28, 5], [56, y, 16, 5]]), ...ticks(82, 12, [18, 14, 18, 10])],
  // Steps, then what came of them.
  experiment: [...ticks(12, 12, [28, 22, 28, 18]), [62, 54, 48, 2, true], [66, 40, 7, 14], [77, 32, 7, 22], [88, 22, 7, 32, true], [99, 28, 7, 26]],
  // The days along the way, and what to pack.
  trip: [[14, 18, 60, 2], [12, 14, 8, 10, true], [40, 14, 8, 10, true], [68, 14, 8, 10, true], ...lines(10, 32, [18, 14, 18]), ...lines(38, 32, [18, 18, 10]), ...lines(66, 32, [14, 18, 14]), ...ticks(94, 14, [12, 10, 12, 8])],
  // A folder, whose pages come in.
  folder: [[14, 14, 20, 6, true], [14, 18, 42, 32, true], [64, 32, 10, 3], [82, 12, 26, 40], ...lines(86, 19, [18, 14, 18, 10])],
};

const SHEET: Record<string, (x: number) => Bar[]> = {
  md: (x) => [[x, 12, 22, 40], [x + 4, 18, 12, 3, true], ...lines(x + 4, 25, [14, 11, 14])],
  canvas: (x) => [[x, 18, 24, 28], [x + 3, 22, 8, 6, true], [x + 13, 34, 8, 6, true]],
  deck: (x) => [[x, 22, 24, 18], [x + 3, 26, 14, 3, true]],
  drawio: (x) => [[x, 18, 24, 28], [x + 8, 22, 8, 5, true], [x + 11, 28, 2, 8, true], [x + 8, 37, 8, 5, true]],
};

/** The first four things of a setup, side by side. */
function sheets(files: readonly string[]): readonly Bar[] {
  return files
    .map((file) => SHEET[file.slice(file.lastIndexOf(".") + 1)])
    .filter((draw) => draw !== undefined)
    .slice(0, 4)
    .flatMap((draw, i) => draw(8 + i * 27));
}

export function SetupPicture({ id, files = [] }: { id: string; files?: readonly string[] }) {
  return (
    <svg viewBox="0 0 120 64" className="kasten-make-picture" aria-hidden="true">
      {(PICTURES[id] ?? sheets(files)).map(([x, y, width, height, dark], i) => (
        <rect key={i} x={x} y={y} width={width} height={height} rx="1.5" className={dark ? "is-dark" : undefined} />
      ))}
    </svg>
  );
}
