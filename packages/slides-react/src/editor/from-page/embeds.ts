// What a page shows inside itself (`![[Flow.drawio]]`, `![[board.canvas]]`) has no words to put on a slide. A diagram becomes its picture;
// the rest become a link in words, so that the marks of the page never stand on a slide. What is kept of the page is what the page says.

import type { DiagramPicture, SlidesHost } from "../host.ts";
import { partsOf } from "./parts.ts";

export interface Embedded {
  /** The Markdown with what a slide can show in place of the embeds. */
  markdown: string;
  /** The pictures of diagrams, by the path the Markdown names them with. */
  diagrams: Map<string, DiagramPicture>;
  /** The page's own Markdown again, of a part of `markdown`. */
  back(markdown: string): string;
}

const EMBED = /^!\[\[([^\]\n]+)\]\]$/;
/** The kinds of files a page shows that a slide has no picture of. */
const FILE = /\.(?:canvas|deck|ya?ml|drawio(?:\.svg)?)$/i;

/** The one embed that some Markdown is, and nothing else: what it names. */
export const loneEmbed = (markdown: string): string | null => EMBED.exec(markdown.trim())?.[1]?.split("|")[0]?.trim() ?? null;

const nameOf = (target: string): string => (target.split("/").pop() ?? target).replace(FILE, "");

export async function withEmbeds(host: SlidesHost, markdown: string): Promise<Embedded> {
  const lines = markdown.split(/\r?\n/);
  const was = new Map<string, string>();
  const diagrams = new Map<string, DiagramPicture>();
  // Only outside of code, where such a line is what the code says.
  for (const part of partsOf(markdown)) {
    if (part.type === "code") continue;
    for (let i = part.line; i < part.line + part.markdown.split("\n").length; i++) {
      const line = (lines[i] ?? "").trim();
      const target = loneEmbed(line);
      if (target === null || !FILE.test(target)) continue;
      let instead = `[[${target}|${nameOf(target)}]]`;
      if (/\.drawio(?:\.svg)?$/i.test(target) && host.drawDiagram) {
        try {
          const picture = await host.drawDiagram(target.replace(/\.svg$/i, ""));
          if (picture) {
            diagrams.set(picture.path, picture);
            instead = `![Diagram: ${picture.name.replace(/[[\]]/g, "")}](<${picture.path}>)`;
          }
        } catch {
          // A diagram that cannot be drawn is a link to it, like the rest.
        }
      }
      was.set(instead, line);
      lines[i] = instead;
    }
  }
  return {
    markdown: was.size > 0 ? lines.join("\n") : markdown,
    diagrams,
    back: (part) =>
      was.size > 0
        ? part
            .split("\n")
            .map((line) => was.get(line.trim()) ?? line)
            .join("\n")
        : part,
  };
}
