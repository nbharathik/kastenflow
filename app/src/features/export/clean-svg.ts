// An SVG from a vault may hold a program (an animation does) or name things on the web. What leaves in an export only draws. It is always
// shown as a picture (`<img>`), where a browser runs nothing; this keeps the program itself and any address from going along.

const GONE = "script, iframe, object, embed, audio, video, handler, listener, metadata";

/** `text` without anything that runs or loads; as it is when it cannot be read as an SVG (then no program draws it either). */
export function cleanSvg(text: string): string {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  if (doc.documentElement.localName !== "svg") return text.replace(/<script\b[\s\S]*?(?:<\/script\s*>|\/>)/gi, "");
  for (const gone of Array.from(doc.querySelectorAll(GONE))) gone.remove();
  for (const element of [doc.documentElement, ...Array.from(doc.querySelectorAll("*"))]) {
    for (const { name, value } of Array.from(element.attributes)) {
      const plain = name.toLowerCase();
      if (plain.startsWith("on")) element.removeAttribute(name);
      // A link on a shape goes nowhere inside a picture, and a picture named by its address would not be there.
      else if ((plain === "href" || plain === "xlink:href" || plain === "src") && !/^\s*(?:#|data:image\/)/i.test(value)) element.removeAttribute(name);
    }
  }
  return new XMLSerializer().serializeToString(doc);
}
