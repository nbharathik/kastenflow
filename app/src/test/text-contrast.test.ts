// Text colours read at 4.5:1 or more (WCAG AA) on every surface text sits
// on, in both themes: the page, the panels and the wells behind fields.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => existsSync(join(dir, "main.tsx")))!;
const CSS = readFileSync(join(SRC, "styles.css"), "utf8");

/** The `--color-*` hex values set in the first block that opens with `selector`. */
function tokens(selector: string): Record<string, string> {
  const start = CSS.indexOf(`${selector} {`);
  if (start < 0) return {};
  const block = CSS.slice(start, CSS.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** `colour` with a tenth of black mixed in (`color-mix(in srgb, colour, #000 10%)`). */
const darker = (colour: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(colour.slice(i, i + 2), 16) * 0.9).toString(16).padStart(2, "0")).join("")}`;

const LIGHT = tokens("@theme static");
const THEMES = { light: LIGHT, dark: { ...LIGHT, ...tokens(':root[data-theme="dark"]') } };

const ACCENTS = ["blue", "violet", "green", "orange", "pink", "graphite"];
// The cascade of styles.css: the theme's block, then the accent's, then the accent's own dark block.
const colours = (theme: "light" | "dark", accent: string) => ({
  ...LIGHT,
  ...(theme === "dark" ? tokens(':root[data-theme="dark"]') : {}),
  ...tokens(`:root[data-accent="${accent}"]`),
  ...(theme === "dark" ? tokens(`:root[data-theme="dark"][data-accent="${accent}"]`) : {}),
});

describe("text on an accent button", () => {
  for (const theme of ["light", "dark"] as const) {
    it(`reads at 4.5:1 or more on a solid button of every accent in the ${theme} theme`, () => {
      const short: string[] = [];
      for (const accent of ACCENTS) {
        const set = colours(theme, accent);
        // Resting, and hovered (a tenth of black mixed into the button, as ui.css does).
        for (const [state, fill] of [["resting", set.accent!], ["hover", darker(set.accent!)]] as const) {
          const r = ratio(set["on-accent"]!, fill);
          if (r < 4.5) short.push(`${accent} ${state}: ${r.toFixed(2)}`);
        }
      }
      expect(short).toEqual([]);
    });
  }
});

describe("picked text", () => {
  const PAGE = readFileSync(join(SRC, "features/pages/editor/styles/tokens.css"), "utf8");
  const hex = (rgb: number[]) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
  const parts = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  /** `share` (0 to 1) of `a` in `b`, as color-mix in srgb. */
  const mix = (a: string, b: string, share: number) => hex(parts(a).map((c, i) => c * share + parts(b)[i]! * (1 - share)));
  const share = (css: string, pattern: RegExp) => Number(pattern.exec(css)![1]) / 100;
  /** A share as the theme and the accent set it: the last rule for them wins. */
  const shareOf = (css: string, name: string, theme: "light" | "dark", accent: string) =>
    [":root", ...(theme === "dark" ? [':root[data-theme="dark"]', `:root[data-theme="dark"][data-accent="${accent}"]`] : [])]
      .flatMap((selector) => [...css.matchAll(/(:root[^\s{]*) \{([^}]*)\}/g)].filter((m) => m[1] === selector).flatMap((m) => [...m[2]!.matchAll(new RegExp(`--${name}: ([\\d.]+)%`, "g"))]))
      .map((m) => Number(m[1]) / 100)
      .at(-1)!;
  const wordMix = share(CSS, /--picked-words: color-mix\(in srgb, color-mix\(in srgb, var\(--color-accent\) ([\d.]+)%/);
  const blockMix = share(PAGE, /--notion-picked-mix: color-mix\(in srgb, var\(--color-accent\) ([\d.]+)%/);
  /** The grounds a page's text has: its own, a card's, and the callouts' and coloured blocks'. */
  const grounds = (theme: "light" | "dark") => {
    const css = theme === "dark" ? PAGE.slice(PAGE.indexOf(':root[data-theme="dark"]')) : PAGE.slice(0, PAGE.indexOf(':root[data-theme="dark"]'));
    return [...css.matchAll(/--notion-[a-z]+-bg: rgb\((\d+) (\d+) (\d+)/g)].map((m) => hex(m.slice(1, 4).map(Number)));
  };

  for (const theme of ["light", "dark"] as const) {
    it(`reads at 4.5:1 or more in words and blocks picked with every accent in the ${theme} theme`, () => {
      const short: string[] = [];
      for (const accent of ACCENTS) {
        const set = colours(theme, accent);
        const tints = {
          words: [mix(set.accent!, set.ink!, wordMix), shareOf(CSS, "picked-words-share", theme, accent)],
          block: [mix(set.accent!, set.ink!, blockMix), shareOf(PAGE, "notion-block-share", theme, accent)],
        } as const;
        for (const [what, [tint, amount]] of Object.entries(tints)) {
          for (const ground of [set.canvas!, set.panel!, ...grounds(theme)]) {
            const r = ratio(set.ink!, mix(tint, ground, amount));
            if (r < 4.5) short.push(`${accent} ${what} on ${ground}: ${r.toFixed(2)}`);
          }
        }
      }
      expect(grounds(theme).length).toBeGreaterThan(8);
      expect(short).toEqual([]);
    });
  }
});

describe("text contrast", () => {
  for (const [theme, colours] of Object.entries(THEMES)) {
    it(`meets AA for ink, muted and faint text in the ${theme} theme`, () => {
      const short: string[] = [];
      for (const text of ["ink", "muted", "faint"]) {
        for (const surface of ["canvas", "panel", "well", "raised"]) {
          const r = ratio(colours[text]!, colours[surface]!);
          if (r < 4.5) short.push(`${text} on ${surface}: ${r.toFixed(2)}`);
        }
      }
      expect(short).toEqual([]);
    });
  }
});

describe("marks and tints", () => {
  const PAGE = readFileSync(join(SRC, "features", "pages", "editor", "styles", "tokens.css"), "utf8");
  const NAMES = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red", "teal"];
  /** The page's colours by name, first as light sets them and then as dark does. */
  const painted = (name: string) => [...PAGE.matchAll(new RegExp(`--notion-${name}: rgb\\((\\d+) (\\d+) (\\d+)`, "g"))].map((m) => `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`);

  it("lets a tag, a status and coloured text be read on their own tint, in both themes", () => {
    const short: string[] = [];
    for (const name of NAMES) {
      const [text, tint] = [painted(name), painted(`${name}-bg`)];
      expect(text).toHaveLength(2);
      for (const i of [0, 1]) {
        const r = ratio(text[i]!, tint[i]!);
        if (r < 4.5) short.push(`${name}, ${i ? "dark" : "light"}: ${r.toFixed(2)}`);
      }
    }
    expect(short).toEqual([]);
  });

  it("draws the edge of a field and the keyboard's ring at 3:1 on every surface", () => {
    expect(CSS).toContain("--focus-ring: 2px solid var(--color-accent);");
    const short: string[] = [];
    for (const [theme, set] of Object.entries(THEMES)) {
      const accents = ["blue", "violet", "green", "orange", "pink", "graphite"].map((name) => ({ ...set, ...tokens(`:root[data-accent="${name}"]`), ...(theme === "dark" ? tokens(`:root[data-theme="dark"][data-accent="${name}"]`) : {}) }).accent!);
      for (const surface of ["canvas", "panel", "well", "raised"]) {
        for (const mark of [set.edge!, ...accents]) {
          const r = ratio(mark, set[surface]!);
          if (r < 3) short.push(`${theme}: ${mark} on ${surface}: ${r.toFixed(2)}`);
        }
      }
    }
    expect(short).toEqual([]);
  });
});
