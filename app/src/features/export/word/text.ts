// What a line of a page reads as plain text: to find a comment's words in it, and to judge how much room it wants.

import type { Inline } from "@kastenflow/web-viewer/render";

/** The words of one element that holds no others. A line break in the page's source is only a space. */
export function wordsOf(node: Inline): string {
  switch (node.type) {
    case "text":
      return node.text.replace(/\s*\r?\n\s*/g, " ");
    case "code":
      return node.text;
    case "mention":
    case "cite":
      return node.label;
    case "break":
      return " ";
    // A tag the app does not draw is not for paper; what stands between two of them is text already.
    case "raw":
      return node.text.replace(/<!--[\s\S]*?-->|<[^>]*>/g, "");
    default:
      return "";
  }
}

export const textOf = (nodes: readonly Inline[]): string => nodes.map((node) => ("children" in node ? textOf(node.children) : wordsOf(node))).join("");
