// Whether a source can be handed to the editor. Given half a file (a sync that
// was cut off, say) the editor shows an empty page, and the next thing drawn
// would be saved over what is left of the diagram, so such a file is not
// opened at all. An empty one is: other apps make a new diagram that way.

const ROOTS = new Set(["mxfile", "mxGraphModel"]);

/** Why the source is not one to open, in words, or null when it is. */
export function notWhole(xml: string): string | null {
  if (xml.trim() === "") return null;
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) return "Its file is damaged, or not all of it is there. It was left as it is.";
  return ROOTS.has(doc.documentElement.nodeName) ? null : "Its file does not hold a diagram. It was left as it is.";
}
