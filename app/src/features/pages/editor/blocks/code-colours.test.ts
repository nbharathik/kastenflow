import { defaultHighlightStyle } from "@codemirror/language";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pageStyle } from "./code-colours";

const css = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");
type Rgb = [number, number, number];

/** Every colour set in the block of `text` that opens with `selector`. */
function tokens(text: string, selector: string): Record<string, Rgb> {
  const start = text.indexOf(`${selector} {`);
  const block = text.slice(start, text.indexOf("\n}", start));
  const out: Record<string, Rgb> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+): #([0-9a-f]{6});/g)) out[m[1]!] = [0, 2, 4].map((i) => parseInt(m[2]!.slice(i, i + 2), 16)) as Rgb;
  for (const m of block.matchAll(/(--[a-z0-9-]+): rgb\((\d+) (\d+) (\d+)\);/g)) out[m[1]!] = [Number(m[2]), Number(m[3]), Number(m[4])];
  return out;
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe("the colours of code", () => {
  const app = css("../../../../styles.css");
  const page = css("../styles/tokens.css");
  const light = { ...tokens(app, "@theme static"), ...tokens(page, ":root") };
  const dark = { ...light, ...tokens(app, ':root[data-theme="dark"]'), ...tokens(page, ':root[data-theme="dark"]') };

  for (const [name, theme] of Object.entries({ light, dark })) {
    it(`read at 4.5:1 or more on the code's card in the ${name} theme`, () => {
      const short: string[] = [];
      for (const spec of defaultHighlightStyle.specs) {
        const { color } = pageStyle(spec) as { color?: string };
        if (!color) continue;
        const names = [...color.matchAll(/--[a-z0-9-]+/g)].map((m) => theme[m[0]]!);
        const share = Number(/(\d+)%/.exec(color)?.[1] ?? 100) / 100;
        const seen = names.length === 2 ? (names[0]!.map((v, i) => v * share + names[1]![i]! * (1 - share)) as Rgb) : names[0]!;
        const r = ratio(seen, theme["--color-panel"]!);
        if (!(r >= 4.5)) short.push(`${color}: ${r.toFixed(2)}`);
      }
      expect(short).toEqual([]);
    });
  }
});
