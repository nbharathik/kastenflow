// Reads the app's design tokens out of its stylesheet text, so the design
// page shows what exists and never keeps a list of its own. Pure: the
// stylesheet text goes in, names come out. `liveStyleText` and `valueOf`
// are the only parts that touch the page.

export interface TokenGroup {
  title: string;
  names: string[];
}

const COMMENT = /\/\*[\s\S]*?\*\//g;

/** The custom properties a stylesheet declares, once each, in the order
 * first written. Tailwind's own `--tw-*` working values and the `--x-*:
 * initial` resets are left out. */
export function customProperties(css: string): string[] {
  const seen = new Set<string>();
  for (const match of css.replace(COMMENT, "").matchAll(/(?:^|[{;\s])(--[a-z0-9][a-z0-9-]*)\s*:/gi)) {
    const name = match[1]!;
    if (!name.startsWith("--tw-")) seen.add(name);
  }
  return [...seen];
}

/** The names of the accents the stylesheet defines (`data-accent="violet"`), in order. */
export function accentsIn(css: string): string[] {
  const seen = new Set<string>();
  for (const match of css.replace(COMMENT, "").matchAll(/\[data-accent=["']([a-z0-9-]+)["']\]/gi)) seen.add(match[1]!);
  return [...seen];
}

/** The z-index values the stylesheet writes, smallest first (a token reads as its own name). */
export function zIndexes(css: string): string[] {
  const seen = new Set<string>();
  for (const match of css.replace(COMMENT, "").matchAll(/z-index:\s*(-?\d+|var\(\s*--[a-z0-9-]+\s*\))/gi)) seen.add(match[1]!);
  return [...seen].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
}

/** The names that start with `prefix`, in order. */
export function withPrefix(names: readonly string[], prefix: string): string[] {
  return names.filter((name) => name.startsWith(prefix));
}

/** Which group a colour token sits in, by its name after `--color-`. */
const COLOUR_GROUPS: ReadonlyArray<readonly [title: string, test: (short: string) => boolean]> = [
  ["Surface", (s) => ["canvas", "panel", "well", "raised", "chosen"].includes(s)],
  ["Ink", (s) => ["ink", "muted", "faint", "ghost", "on-accent", "knob"].includes(s)],
  ["Line", (s) => s.startsWith("line")],
  ["Accent", (s) => s === "accent" || s === "soft"],
  ["State", (s) => ["danger", "success", "warning", "favourite", "hover", "selected", "scrim"].includes(s)],
  ["Highlight", (s) => s.startsWith("highlight-")],
];

/** The `--color-*` tokens grouped by what they are for; a token that fits no group goes under "Other". */
export function groupColours(names: readonly string[]): TokenGroup[] {
  const groups: TokenGroup[] = [...COLOUR_GROUPS.map(([title]) => ({ title, names: [] as string[] })), { title: "Other", names: [] }];
  for (const name of withPrefix(names, "--color-")) {
    const short = name.slice("--color-".length);
    const at = COLOUR_GROUPS.findIndex(([, test]) => test(short));
    groups[at === -1 ? groups.length - 1 : at]!.names.push(name);
  }
  return groups.filter((group) => group.names.length > 0);
}

/** All the CSS text the page has loaded, rules inside layers and media included. */
export function liveStyleText(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) parts.push(rule.cssText);
    } catch {
      // A sheet from another origin cannot be read.
    }
  }
  return parts.join("\n");
}

/** A token's value on the page now, for the theme and accent that are showing. */
export function valueOf(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** `[...]` of every member of a union, so a list that forgets one fails to compile. */
export function allOf<T extends string>() {
  return <const A extends readonly T[]>(list: A & (Exclude<T, A[number]> extends never ? unknown : never)): A => list;
}
