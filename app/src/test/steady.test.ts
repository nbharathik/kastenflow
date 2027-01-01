// Text stands still. What takes room in the window (the sidebar, a panel, a
// column, a fold, another pane or view) is there or gone in one picture, and
// so is everything that makes room for it: words that are moved, scaled or
// made narrower step by step are drawn anew at each one, which is seen as a
// blur and a shake. Only what lies over the page may move (menus, dialogs,
// toasts), and rows that change places (lib/flip.ts).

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
      const docked = about.some((last) => !last.includes("::") && DOCKED.some((name) => new RegExp(`^(?:[^(]*)\\.${name}(?![\\w-])`).test(last)));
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

it("keeps the room of the scroll bar in the page and in the views that scroll", () => {
  const styles = readFileSync(join(PLACES[0]!, "styles.css"), "utf8");
  const rule = /\.kasten-page-main,([^{}]*)\{\s*scrollbar-gutter: stable;/.exec(styles)?.[1];
  for (const name of ["[data-scroll-root]:has(> .ui-frame:not(.is-full))", ".side-scroll", ".ui-side-body", ".ks-sp-body"]) expect(rule).toContain(name);
});
