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

/** The inside of a link to the view called `view`, from `link`, the inside of a link to the project's page. */
export function viewLink(link: string, view: string): string {
  const bar = link.indexOf("|");
  const [target, alias] = bar < 0 ? [link, ""] : [link.slice(0, bar), link.slice(bar)];
  return `${target.trim()}#${MARK}${view}${alias}`;
}
