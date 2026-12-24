// Two rules for effects, read from the sources.
//
// An effect returns nothing or its cleanup. One written with an expression
// body, `useEffect(() => el.scrollIntoView())`, returns whatever the call
// returns, and newer engines return a Promise from the scroll methods: React
// then calls the Promise as a cleanup, and the view fails with "destroy is
// not a function". So an effect's arrow has a block body, returns a cleanup
// arrow directly, or is `void`.
//
// What an effect frees, that same effect makes, and it does not leave it in
// state. A tab kept ready is hidden, not closed (shell/KeepAlive.tsx): the
// cleanups run and the state stays, so a freed engine, document or editor
// would be drawn when the tab is shown again. What has to last until the tab
// is closed is held with `useKept` (lib/use-kept.ts).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/** The app's sources; the tests run from `app/`. */
const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => existsSync(join(dir, "main.tsx")))!;
/** The slide editor's, which is drawn in the app's tabs. */
const SLIDES = join(SRC, "../../packages/slides-react/src");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** An effect whose arrow has an expression body that is not a cleanup arrow or `void`. */
const EXPRESSION_EFFECT = /\buse(?:Layout|Insertion)?Effect\(\s*\(\)\s*=>(?!\s*(?:\{|\(\)\s*=>|void\b))/g;

const EFFECT = /\buse(?:Layout|Insertion)?Effect\(/g;
/** `x.dispose()`, `x.current?.destroy()`, `x.task.terminate()`: what is freed, by the name it is reached through. */
const FREED = /([A-Za-z_]\w*)(?:\??\.\w+)*?\??\.(?:dispose|destroy|terminate|free|unmount)\(\)/g;
const STATE = /\[\s*\w*\s*,\s*(set\w+)\s*\]\s*=\s*useState\b/g;

/** The show is drawn in a root of its own over the window, never in a tab. */
const NEVER_HIDDEN = ["present/audio/AudioLayer.tsx"];

/** What stands between the bracket that opened just before `from` and the one that closes it, without its comments. */
function insideBrackets(text: string, from: number): string {
  const next = (what: string, at: number) => (text.indexOf(what, at) + 1 || text.length) - 1;
  let depth = 1;
  let out = "";
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === "/" && text[i + 1] === "/") i = next("\n", i);
    else if (c === "/" && text[i + 1] === "*") i = next("*/", i) + 1;
    else {
      if (c === '"' || c === "'" || c === "`") {
        const start = i;
        for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
        out += text.slice(start, i + 1);
        continue;
      }
      if (c === "(") depth++;
      if (c === ")" && --depth === 0) return out;
      out += c;
    }
  }
  return out;
}

/** What is wrong with how an effect frees things, in words. `setters` are those of the state in its file. */
function wrongFrees(effect: string, setters: readonly string[]): string[] {
  return [...new Set([...effect.matchAll(FREED)].map((m) => m[1]!))].flatMap((name) => {
    const declared = `\\b(?:const|let|var)\\s+(?:${name}\\b|[{[][^=;]*\\b${name}\\b)`;
    const given = `(?<![.\\w])${name}\\s*=>|\\(\\s*${name}\\b[^()]*\\)\\s*(?::[^=]+)?=>`;
    const assigned = `(?<![.\\w])${name}(?:\\.current)?\\s*(?:\\?\\?)?=(?![=>])`;
    if (!new RegExp(`${declared}|${given}|${assigned}`).test(effect)) return [`frees ${name}, which it did not make`];
    // One that the cleanup also takes out of the state is fine.
    const cleanup = effect.slice(effect.lastIndexOf("return () =>"));
    const kept = setters.filter((set) => !cleanup.includes(`${set}(null)`)).flatMap((set) => [...effect.matchAll(new RegExp(`\\b${set}\\(`, "g"))]);
    return kept.some((m) => new RegExp(`\\b${name}\\b`).test(insideBrackets(effect, m.index + m[0].length))) ? [`frees ${name}, which stays in state`] : [];
  });
}

/** Every effect of a file that frees something it should not, with its line. */
function wrongEffects(text: string): string[] {
  const setters = [...text.matchAll(STATE)].map((m) => m[1]!);
  return [...text.matchAll(EFFECT)].flatMap((m) => wrongFrees(insideBrackets(text, m.index + m[0].length), setters).map((why) => `${text.slice(0, m.index).split("\n").length} ${why}`));
}

describe("effects", () => {
  it("return nothing or a cleanup, never what a call returns", () => {
    const found = sources(SRC).flatMap((path) => {
      const text = readFileSync(path, "utf8");
      return [...text.matchAll(EXPRESSION_EFFECT)].map((m) => `${relative(SRC, path)}:${text.slice(0, m.index).split("\n").length}`);
    });
    expect(found).toEqual([]);
  });

  it("free only what they made, and leave none of it in state", () => {
    // The two ways a view breaks when its tab is shown again.
    expect(wrongEffects("const index = useMemo(open, []);\nuseEffect(() => () => index.dispose(), [index]);")).toEqual(["2 frees index, which it did not make"]);
    expect(wrongEffects("const [doc, setDoc] = useState(null);\nuseEffect(() => { const made = open(); setDoc(made); return () => made.destroy(); }, []);")).toEqual(["2 frees made, which stays in state"]);

    const found = [SRC, SLIDES].flatMap((root) =>
      sources(root)
        .filter((path) => !NEVER_HIDDEN.some((name) => path.replaceAll("\\", "/").endsWith(name)))
        .flatMap((path) => wrongEffects(readFileSync(path, "utf8")).map((wrong) => `${relative(SRC, path)}:${wrong}`)),
    );
    expect(found).toEqual([]);
  });
});
