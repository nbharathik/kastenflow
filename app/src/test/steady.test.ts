// Text stands still. What takes room in the window (the sidebar, a panel, a
// column, a fold, another pane or view) is there or gone in one picture, and
// so is everything that makes room for it: words that are moved, scaled or
// made narrower step by step are drawn anew at each one, which is seen as a
// blur and a shake. Only what lies over the page may move (menus, dialogs,
// toasts, a side peek on its way out), and rows that change places
// (lib/flip.ts).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

/** The app's sources and those of the slide editor; the tests run from `app/`. */
const ROOT = [join(process.cwd(), ".."), process.cwd()].find((dir) => existsSync(join(dir, "app", "src", "main.tsx")))!;
const PLACES = ["app/src", "packages/slides-react/src/editor"].map((dir) => join(ROOT, dir));

const files = (dir: string, pattern: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, pattern);
    return pattern.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
const named = (path: string) => relative(ROOT, path).replaceAll("\\", "/");

/** What stands beside the page or round it. */
const DOCKED = ["side-dock", "side-slide", "side", "kasten-panes", "kasten-pane", "kasten-page", "kasten-page-main", "ui-side", "ui-side-content", "kasten-stack", "kasten-ai-panels", "kasten-chat", "kasten-peek-side", "kasten-search-reader", "kg-beside", "history-layer", "kasten-cal-sheet", "ks-body", "ks-beside", "ks-center", "ks-stage", "ks-page", "ks-notes", "ks-filmstrip-wrap", "ks-panel-host", "ks-side-panel", "ks-dock"];

it("gives nothing that takes room in the window a movement of its own", () => {
  const found = PLACES.flatMap((dir) => files(dir, /\.css$/)).flatMap((path) => {
    const bare = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    return [...bare.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, head, body]) => {
      // The last compound of each selector: what the rule is about.
      const about = head!.split(",").map((one) => one.trim().split(/[\s>+~]+/).pop() ?? "");
      // What is closed gave its room back, and lies over the page on its way out.
      const docked = about.some((last) => !last.includes("::") && !/\[data-state="closing"\]|\[data-ghost\]/.test(last) && DOCKED.some((name) => new RegExp(`^(?:[^(]*)\\.${name}(?![\\w-])`).test(last)));
      const moves = [...body!.matchAll(/(?<![\w-])(transition|animation)\s*:\s*([^;]+);/g)].filter(([, , value]) => value!.trim() !== "none" && /translate|transform|opacity|scale|width|height|margin|padding|all|kasten-|ks-/.test(value!));
      return docked && moves.length > 0 ? [`${named(path)} ${head!.trim().replace(/\s+/g, " ")}`] : [];
    });
  });
  expect(found).toEqual([]);
});

it("moves things from code in these places only", () => {
  const MOVES: Record<string, string> = {
    "app/src/lib/flip.ts": "rows that change places",
    "app/src/lib/drop.ts": "what was dragged, to where it was let go",
    "app/src/shell/tab-drag.ts": "a tab that was dragged",
    "app/src/features/tags/views/kanban/ghost.ts": "a card that was dragged",
    "app/src/features/chat/use-popup.ts": "the small chat over the page, to its corner",
    "app/src/features/pages/editor/take-in-motion.ts": "blocks an agent moved while the page is looked at",
    "app/src/features/pages/editor/menus/block-drag.ts": "a block that was dragged, unseen until its copy is there",
    "packages/slides-react/src/editor/motion.ts": "what the slide editor moves: elements after an undo, rows, handles",
  };
  const found = PLACES.flatMap((dir) => files(dir, /\.tsx?$/))
    .filter((path) => /\.animate\??\.?\(/.test(readFileSync(path, "utf8")))
    .map(named);
  expect(found.filter((path) => !(path in MOVES))).toEqual([]);
  // The list is true: what no longer moves anything comes off it.
  expect(Object.keys(MOVES).filter((path) => !found.includes(path))).toEqual([]);
});

/** Each rule of a style sheet with what it sets itself, without the rules nested in it. */
function rulesOf(css: string): { name: string; sets: string }[] {
  const out: { name: string; sets: string }[] = [];
  const open: typeof out = [];
  let text = "";
  for (const sign of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (sign === "{") {
      const own = text.lastIndexOf(";") + 1;
      if (open.length > 0) open.at(-1)!.sets += text.slice(0, own);
      const rule = { name: text.slice(own).trim().replace(/\s+/g, " ").replace(/^& /, ""), sets: "" };
      out.push(rule);
      open.push(rule);
      text = "";
    } else if (sign === "}") {
      const rule = open.pop();
      if (rule) rule.sets += text;
      text = "";
    } else text += sign;
  }
  return out;
}

it("keeps the room of its scroll bar in everything that scrolls up and down", () => {
  // These are as long as what is in them when they open (menus), scroll to the side only, or are drawn to their own size.
  const WITHOUT: Record<string, string> = {
    ".kasten-popup.kasten-menu-box": "a menu",
    ".kasten-popup.kasten-menu-list": "a menu",
    ".kasten-siblings > .ui-list": "a menu",
    ".kasten-pop.is-floating": "a menu",
    ".kasten-board-menu": "a menu",
    ".kasten-chat-menu": "a menu",
    ".kasten-chat-changes-menu": "a menu",
    ".kasten-chat-model-menu": "a menu, with the list that scrolls in it",
    ".kasten-form-list": "a menu",
    ".ks-popover": "a menu",
    ".ks-pv-menu": "a menu",
    ".ui-days-panel": "a month of days, which fits",
    ".kasten-ext-pop-host .kasten-popup.kasten-ext-pop": "one event of a calendar",
    ".kasten-browser-stage": "a web page, which has bars of its own",
    ".kasten-cal-hours": "no bar is drawn",
    ".maths-text": "lines that do not wrap",
    ".ks-cp-code": "lines that do not wrap",
    ".ks-pv pre": "lines that do not wrap",
    ".ks-cs-area.is-code": "lines that do not wrap",
    ".kae-words textarea": "lines that lie over others, letter on letter",
    ".ks-stage": "the slide, as large as there is room",
    ".ks-side-panel": "holds the box that scrolls",
    ".ks-presenter": "holds the boxes that scroll",
    ".kae": "holds the boxes that scroll",
  };
  const kept = new Set<string>();
  const found = ["app/src", "packages/slides-react/src", "packages/animation/src"]
    .flatMap((dir) => files(join(ROOT, dir), /\.css$/))
    .filter((path) => !/[\\/](dev|smart-kit|site)[\\/]/.test(path))
    .flatMap((path) => {
      return rulesOf(readFileSync(path, "utf8")).flatMap(({ name, sets }) => {
        if (!/(?<![\w-])overflow(-y)?\s*:\s*(auto|scroll|hidden auto|hidden scroll)\s*(;|$)/.test(sets) || /scrollbar-gutter\s*:/.test(sets)) return [];
        const reason = Object.keys(WITHOUT).find((one) => one === name || one.endsWith(` ${name}`));
        if (reason) kept.add(reason);
        return reason ? [] : [`${named(path)} ${name}`];
      });
    });
  expect(found).toEqual([]);
  // The list is true.
  expect(Object.keys(WITHOUT).filter((one) => !kept.has(one))).toEqual([]);
  // And those written with a class of Tailwind, and the pane of a view.
  const styles = readFileSync(join(PLACES[0]!, "styles.css"), "utf8");
  expect(styles).toMatch(/:where\(\.overflow-y-auto, \.overflow-auto\):not\(\[data-scroll-root\]\),\s*\[data-scroll-root\]:has\(> \.ui-frame:not\(\.is-full\)\) \{\s*scrollbar-gutter: stable;/);
});

it("lets the views in the sidebar end where the pages under them do, with a scroll bar that takes room and without one", () => {
  const css = readFileSync(join(ROOT, "app/src/shell/sidebar/sidebar.css"), "utf8");
  const rule = (name: string) => new RegExp(`\\.${name} \\{([^}]*)\\}`).exec(css)![1]!;
  /** The right one of a margin or padding of up to four sides, or its own line. */
  const right = (body: string, what: "margin" | "padding") => {
    const own = new RegExp(`${what}-right: ([^;]+);`).exec(body)?.[1];
    return own ?? new RegExp(`${what}: ([^;]+);`).exec(body)![1]!.match(/[\w-]+\((?:[^()]|\([^()]*(?:\([^()]*\))?[^()]*\))*\)|\S+/g)![1];
  };
  for (const what of ["margin", "padding"] as const) expect(right(rule("side-views"), what)).toBe(right(rule("side-scroll"), what));
  for (const name of ["side-views", "side-scroll"]) expect(rule(name)).toContain("scrollbar-gutter: stable");
});
