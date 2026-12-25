// What a slide is made of, as the check looks at it: every element that is drawn, those in groups too, and every text each of them holds.

import type { Element, Slide, TableCell, Text, Theme } from "@kasten-slides/wasm";

import { layoutTable } from "../../render/table-layout.ts";
import { type CellLook, cellStyleOf, lookAt } from "../../render/table-style.ts";
import { type Box, boxOf, placeholderOf } from "../../theme/index.ts";

/** The way to a value inside an element: keys, and places in lists. */
export type Path = readonly (string | number)[];

export interface Drawn {
  element: Element;
  box: Box | null;
  /** The groups it is in, outermost first. */
  within: readonly string[];
  /** Whether it or a group it is in is locked. */
  locked: boolean;
}

/** The elements that are drawn, bottom to top; a group is what it holds. */
export function drawnOn(theme: Theme, layout: string, elements: readonly Element[], within: readonly string[] = [], locked = false): Drawn[] {
  return elements.flatMap((element): Drawn[] => {
    const held = locked || Boolean(element.locked);
    if (element.type === "group") return drawnOn(theme, layout, element.children, [...within, element.id], held);
    return [{ element, box: boxOf(theme, layout, element), within, locked: held }];
  });
}

export interface Words {
  text: Text;
  path: Path;
  /** The text style the box starts from. */
  base: string;
  cell?: { cell: TableCell; look: CellLook | undefined };
}

/** The texts of an element: a box's words, a connector's label, the cells of a table. */
export function wordsIn(theme: Theme, slide: Pick<Slide, "layout">, { element, box }: Drawn): Words[] {
  switch (element.type) {
    case "text":
    case "shape":
      return element.text ? [{ text: element.text, path: ["text"], base: placeholderOf(theme, slide.layout, element)?.style ?? "body" }] : [];
    case "connector":
      return element.label ? [{ text: element.label, path: ["label"], base: "caption" }] : [];
    case "table": {
      const laid = layoutTable(element, box?.w ?? 0, box?.h ?? 0);
      const looks = new Map(laid.cells.flat().map((at) => [at.cell, lookAt(theme, element, laid, at)]));
      const base = cellStyleOf(theme);
      return element.rows.flatMap((row, r) => row.cells.map((cell, c) => ({ text: cell.text, path: ["rows", r, "cells", c, "text"], base, cell: { cell, look: looks.get(cell) } })));
    }
    default:
      return [];
  }
}
