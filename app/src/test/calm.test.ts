// The pointer crosses the window all the time, and what it passes keeps still. The tools, edges and marks of a thing, and the ground, the
// line or the shadow of a row or a card, wait until the pointer rests there (`--motion-rest`). Only what one presses, such as a button or
// a line of a menu, takes its soft tint at once. Nothing moves or grows under the pointer.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const PLACES = ["app/src", "packages/slides-react/src", "packages/animation/src", "packages/canvas/src"];
/** Pages of their own, which are never in the app's window: smart pages, published ones, and what a slide export writes. */
const OWN_PAGES = /smart-kit|publish\/site|html-[\w-]+\.css$/;

const files = (ending: RegExp) =>
  PLACES.flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .map((name) => `${dir}/${name.replaceAll("\\", "/")}`)
      .filter((name) => ending.test(name) && !/\.test\.tsx$/.test(name) && !OWN_PAGES.test(name))
      .map((name) => ({ name, text: readFileSync(join(ROOT, name), "utf8") })),
  );

interface Rule {
  at: string;
  /** With the selectors it is nested in. */
  selector: string;
  body: string;
}

/** Every rule of a sheet, each with its own declarations only. */
function rulesOf({ name, text }: { name: string; text: string }): Rule[] {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, (words) => words.replace(/[^\n]/g, " "));
  const found: Rule[] = [];
  const open: { head: string; body: string; line: number }[] = [];
  let from = 0;
  for (const { index, 0: mark } of css.matchAll(/[{};]/g)) {
    const words = css.slice(from, index).trim().replace(/\s+/g, " ");
    from = index + 1;
    if (mark === "{") {
      open.push({ head: words, body: "", line: css.slice(0, index).split("\n").length });
      continue;
    }
    const rule = open.at(-1);
    if (!rule) continue;
    if (words) rule.body += `${words}; `;
    if (mark === ";") continue;
    const selector = open.map(({ head }) => head).filter((head) => !head.startsWith("@")).join(" ");
    if (rule.body) found.push({ at: `${name}:${rule.line}`, selector, body: rule.body });
    open.pop();
  }
  return found;
}

/** A selector without what it leaves out. */
const without = (selector: string): string => {
  const shorter = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
  return shorter === selector ? selector : without(shorter);
};
/** The parts of a list of selectors. */
const parts = (selector: string) => selector.split(/,(?![^(]*\))/).map((one) => one.trim());
/** The last thing in a part that the pointer is on. */
const under = (part: string) => part.split(/[\s>+~]+(?![^(]*\))/).findLast((one) => one.includes(":hover")) ?? "";

const hovers = files(/\.css$/).flatMap(rulesOf).filter(({ selector }) => without(selector).includes(":hover"));
const waits = ({ body }: Rule) => /var\(--(?:motion|ks)-rest\b|\b200ms\b/.test(body);
const names = (rules: Rule[]) => rules.map(({ at, selector, body }) => `${at} ${selector} { ${body}}`);

/** Faint on purpose, so that it lies less on a talk or a page in focus, and clear as the pointer goes to it. */
const FAINT = [".kasten-focus-hint", ".kasten-present", ".kasten-present-hud", ".ks-show .ks-show-toolbar"];
/** What is chosen, or where the keys are, looks so anyway. */
const CHOSEN = /\[(?:data-(?:picked|current|lit|open|drop-into)|aria-(?:selected|checked|pressed|current))|\.is-(?:selected|picked|active|current|on)\b/;

describe("under the pointer", () => {
  it("is looked for in every sheet", () => {
    expect(hovers.length).toBeGreaterThan(400);
    expect(hovers.some(waits)).toBe(true);
  });

  it("nothing appears because it passes: it has to rest", () => {
    const shows = hovers.filter((rule) => /(?:^|; )(?:opacity|visibility|display|clip-path):/.test(rule.body) && !waits(rule));
    expect(names(shows.filter(({ selector }) => !FAINT.some((name) => parts(selector).some((part) => part.startsWith(name)))))).toEqual([]);
    // The list names only what is there.
    for (const name of FAINT) expect(shows.some(({ selector }) => selector.includes(name)), name).toBe(true);
  });

  it("nor does anything the page editor brings along: its tools come by a click (styles/tools.css)", () => {
    const styles = join(ROOT, "app/src/features/pages/editor/styles");
    const brought = [...readFileSync(join(styles, "crepe.css"), "utf8").matchAll(/theme\/common\/([\w-]+\.css)/g)].flatMap(([, name]) =>
      rulesOf({ name: name!, text: readFileSync(join(ROOT, "app/node_modules/@milkdown/crepe/lib/theme/common", name!), "utf8") }),
    );
    // The small panel of a link is open by then: the address in it gets a line, as a link does.
    const shows = brought.filter(({ selector, body }) => without(selector).includes(":hover") && /(?:^|; )(?:opacity|visibility|display|clip-path):/.test(body) && !selector.includes(".milkdown-link-preview"));
    expect(shows.length).toBeGreaterThan(0);
    const tools = readFileSync(join(styles, "tools.css"), "utf8");
    expect(names(shows.filter(({ selector }) => !tools.includes(selector.match(/\.[\w-]+/g)!.at(-1)!)))).toEqual([]);
  });

  it("a row, a card and a tile light up as it rests on them", () => {
    const lights = hovers.filter(
      (rule) =>
        /(?:^|; )(?:background(?:-color)?|border(?:-color)?|box-shadow):/.test(rule.body) &&
        parts(without(rule.selector)).some((part) => /(?:\.(?:[\w-]+-)?(?:row|card|tile)(?![\w-])|\[data-row\])/.test(under(part)) && !CHOSEN.test(part)),
    );
    expect(lights.length).toBeGreaterThan(20);
    expect(names(lights.filter((rule) => !waits(rule)))).toEqual([]);
  });

  it("nothing moves, grows or changes its room, but for a name that is cut a little earlier where a row's tools stand", () => {
    const moves = /(?:^|; )(?:transform|scale|translate|rotate|(?:min-|max-)?(?:width|height)|padding|margin|inset|top|left|right|bottom|gap|font-(?:size|weight)|letter-spacing|border-width)[\w-]*:/;
    const found = hovers.filter(({ body }) => moves.test(body));
    expect(names(found.filter((rule) => !rule.selector.endsWith("> .kasten-table-cell.is-title:not(.is-editing)") || !waits(rule)))).toEqual([]);
  });

  it("no component lights up a row by itself: that is what `ui-wakes` and `ui-lifts` are for", () => {
    const found = files(/\.tsx$/).flatMap(({ name, text }) =>
      [...text.matchAll(/\bgroup-hover[\w/-]*:|\bhover:(?:-?[a-z]+)[\w[\]()/.%-]*/g)].flatMap(({ index, 0: word }) => {
        const before = text.slice(0, index);
        const tag = [...before.matchAll(/<([A-Za-z][\w.]*)[\s>]/g)].at(-1);
        const inTag = text.slice(tag?.index ?? 0, index + 400);
        const calm = /^hover:(?:text|bg|underline|ring|border|no-underline|decoration|fill|stroke)/.test(word);
        const row = /^(?:li|tr|td|ul|ol|div|section|article|p)$/.test(tag?.[1] ?? "") && /^hover:(?:bg|ring|border)/.test(word) && !/role="(?:option|menuitem|button)"/.test(inTag);
        return calm && !row ? [] : [`${name}:${before.split("\n").length} ${word}`];
      }),
    );
    expect(found).toEqual([]);
  });
});
