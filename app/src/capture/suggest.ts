// What a `#` or `>` being typed may become: the tags there are and the
// projects, by the letters after the mark.

export interface Known {
  /** The most used first. */
  tags: readonly string[];
  projects: readonly { slug: string; title: string }[];
}

export interface Suggestion {
  key: string;
  /** What it is, for the icon. */
  kind: "tag" | "project";
  label: string;
  /** The text with it written in, and where the caret goes. */
  text: string;
  caret: number;
}

const SHOWN = 5;
/** A mark after a space or, for a tag, at the start of a line (there `>` is a quote). */
const TYPED = /(?:^|\s)(#[\p{Alphabetic}\p{N}_/-]*)$|\s(>[^>\n]{0,40})$/u;

/** What the mark right before the caret can become; none when there is no such mark or it is written out. */
export function suggest(text: string, caret: number, { tags, projects }: Known): Suggestion[] {
  const after = text.slice(caret);
  // In the middle of a word nothing is being added.
  if (/^[^\s]/.test(after)) return [];
  const found = TYPED.exec(text.slice(0, caret));
  const typed = found?.[1] ?? found?.[2];
  if (!typed) return [];
  const query = typed.slice(1).toLowerCase();
  const from = caret - typed.length;
  const made = (kind: Suggestion["kind"], name: string, key: string): Suggestion => {
    const mark = `${typed[0]}${name}`;
    const rest = after.startsWith(" ") ? after : ` ${after}`;
    return { key: `${kind}:${key}`, kind, label: name, text: text.slice(0, from) + mark + rest, caret: from + mark.length + 1 };
  };
  const words = (name: string) => name.toLowerCase().split(/[\s/_-]+/);
  const fits = (name: string) => name.toLowerCase().startsWith(query) || words(name).some((word) => word.startsWith(query));
  if (typed[0] === "#") {
    return tags
      .filter((tag) => fits(tag) && tag.toLowerCase() !== query)
      .slice(0, SHOWN)
      .map((tag) => made("tag", tag, tag));
  }
  return projects
    .filter((p) => fits(p.title) && p.title.toLowerCase() !== query)
    .slice(0, SHOWN)
    .map((p) => made("project", p.title, p.slug));
}
