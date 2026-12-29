// A widget's text as the fenced block that stands in a page.

/** The strict fence for `source`, without a line end after it. Longer than any run of backticks in the text, so nothing in it can close it. */
export function fenceOf(source: string): string {
  const longest = Math.max(2, ...(source.match(/^\s*`{3,}/gm) ?? []).map((run) => run.trim().length));
  const mark = "`".repeat(longest + 1);
  return `${mark}widget\n${source.replace(/\s+$/, "")}\n${mark}`;
}
