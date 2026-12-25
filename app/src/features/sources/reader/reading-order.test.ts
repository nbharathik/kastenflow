import { expect, it } from "vitest";

import type { Highlight, PdfRect } from "../../../lib/vault/types";
import type { PageWords } from "../pdf/words";
import { beginsOn, readingOrder } from "./reading-order";

const mark = (id: string, rect: PdfRect) => ({ id, page: 1, rects: [rect] }) as unknown as Highlight;

it("reads the left column to its end before the right one", () => {
  const items = [[50, 700], [50, 100], [320, 700], [320, 100]].map(([x, y]) => ({ str: "words", box: [x!, y!, x! + 200, y! + 10] as PdfRect }));
  const list = [mark("right top", [330, 700, 400, 710]), mark("left foot", [60, 100, 120, 110]), mark("left top", [50, 700, 90, 710])];
  const begins = beginsOn({ items } as unknown as PageWords, list)!;
  expect(readingOrder(list, new Map([[1, begins]])).map((h) => h.id)).toEqual(["left top", "left foot", "right top"]);
  // Not known: down the page.
  expect(readingOrder(list).map((h) => h.id)).toEqual(["left top", "right top", "left foot"]);
  expect(beginsOn({ items: [] } as unknown as PageWords, list)).toBeNull();
});
