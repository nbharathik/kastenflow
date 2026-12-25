// The link to a view of a project: `[[Trip#view:Board]]`. The part before the
// `#` is a link to the project's page like any other, so it is kept up to date
// when the project is renamed or moved, and an app that does not know views
// goes to that page. Pure functions.

const MARK = "view:";

/** The view a link's heading names (`view:Board` is Board), or null when it names a heading. */
export function viewInHeading(heading: string): string | null {
  const name = heading.trim().toLowerCase().startsWith(MARK) ? heading.trim().slice(MARK.length).trim() : "";
  return name || null;
}

/** The inside of a link to the view called `was`, now called `name`; null when it names something else. All but the name stays as it is written. */
export function renamedInLink(link: string, was: string, name: string): string | null {
  const bar = link.indexOf("|");
  const target = bar < 0 ? link : link.slice(0, bar);
  const hash = target.indexOf("#");
  if (hash < 0 || viewInHeading(target.slice(hash + 1))?.toLowerCase() !== was.trim().toLowerCase()) return null;
  const at = target.indexOf(":", hash) + 1;
  const [, before, after] = /^(\s*).*?(\s*)$/.exec(target.slice(at))!;
  return `${target.slice(0, at)}${before}${name}${after}${bar < 0 ? "" : link.slice(bar)}`;
}

/** The inside of a link to the view called `view`, from `link`, the inside of a link to the project's page. */
export function viewLink(link: string, view: string): string {
  const bar = link.indexOf("|");
  const [target, alias] = bar < 0 ? [link, ""] : [link.slice(0, bar), link.slice(bar)];
  return `${target.trim()}#${MARK}${view}${alias}`;
}
