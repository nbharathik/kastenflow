// The still of an animation is cleaned before it is kept: only the elements and attributes of a drawing stay, links only to places
// inside the picture, pictures only when they are held in it. The vault's own code cleans by the same rules, so this is what keeps a
// file good where there is no vault, and what a page shows from a frame it does not trust.

const ELEMENTS = new Set(["svg", "g", "defs", "title", "desc", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "text", "tspan", "image", "use", "linearGradient", "radialGradient", "stop", "clipPath", "marker", "symbol", "pattern", "mask"]);
const ATTRIBUTES = new Set(
  "x y width height cx cy r rx ry x1 y1 x2 y2 points d transform fill stroke stroke-width stroke-dasharray stroke-dashoffset stroke-linejoin stroke-linecap stroke-miterlimit opacity fill-opacity stroke-opacity fill-rule clip-rule font-family font-size font-weight font-style text-anchor text-decoration dominant-baseline letter-spacing viewBox preserveAspectRatio id class clip-path mask marker-start marker-mid marker-end markerWidth markerHeight refX refY orient markerUnits offset stop-color stop-opacity gradientUnits gradientTransform patternUnits clipPathUnits maskUnits spreadMethod fx fy visibility display dx dy rotate textLength lengthAdjust".split(" "),
);
const HELD = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]*$/;
const XLINK = "http://www.w3.org/1999/xlink";
const XML = "http://www.w3.org/XML/1998/namespace";

export class StillFault extends Error {}

/** The inside of an SVG with only what a drawing needs. Throws when it cannot be read. */
export function cleanStill(still: string): string {
  const inner = /^\s*(?:<\?xml[^>]*\?>\s*)?<svg[\s>]/.test(still) ? still : `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="${XLINK}">${still}</svg>`;
  if (/<!(?:DOCTYPE|ENTITY)/i.test(inner)) throw new StillFault("The still picture holds a declaration, which is not allowed.");
  const doc = new DOMParser().parseFromString(inner, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.getElementsByTagName("parsererror").length) throw new StillFault("The still picture cannot be read.");
  const out = new XMLSerializer();
  const visit = (node: Element): void => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) continue;
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }
      const element = child as Element;
      if (element.namespaceURI !== "http://www.w3.org/2000/svg" || !ELEMENTS.has(element.localName)) {
        element.remove();
        continue;
      }
      for (const attribute of [...element.attributes]) {
        const { name, value } = attribute;
        const link = attribute.localName === "href" && (attribute.namespaceURI === null || attribute.namespaceURI === XLINK);
        const kept = link
          ? value.trim().startsWith("#") || (element.localName === "image" && HELD.test(value.trim()))
          : attribute.namespaceURI === XML
            ? name === "xml:space"
            : ATTRIBUTES.has(name) && !/javascript:/i.test(value) && (!/url\(/i.test(value) || /^\s*url\(\s*["']?#[^)]*\)\s*$/i.test(value));
        if (!kept) element.removeAttributeNode(attribute);
      }
      visit(element);
    }
  };
  visit(root);
  return [...root.childNodes]
    .map((node) => out.serializeToString(node))
    .join("")
    .replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "")
    .trim();
}
