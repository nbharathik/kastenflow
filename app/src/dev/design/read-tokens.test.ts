import { describe, expect, it } from "vitest";

import { accentsIn, customProperties, groupColours, withPrefix, zIndexes } from "./read-tokens";

const CSS = `
@theme static {
  /* a comment with --color-fake: red */
  --color-canvas: #fff;
  --color-ink: #111;
  --color-line-strong: rgb(0 0 0 / 0.16);
  --color-accent: #07f;
  --color-danger: #c00;
  --color-highlight-pink: rgb(250 214 229);
  --color-odd: #123;
  --text-*: initial;
  --text-13: 0.8125rem;
  --radius-sm: 4px;
  --tw-shadow: 0 0 #0000;
}
:root[data-theme="dark"] { --color-canvas: #191919; }
:root[data-accent="violet"] { --color-accent: #6d5dfc; }
:root[data-theme="dark"][data-accent='green'] { --color-accent: #3fbf85; }
.a { z-index: 40; color: var(--color-ink); }
.b { z-index: var(--z-menu); }
.c { z-index: 5; }
`;

describe("customProperties", () => {
  it("lists each declared name once, in order, without comments, resets or Tailwind internals", () => {
    const names = customProperties(CSS);
    expect(names).toEqual([
      "--color-canvas",
      "--color-ink",
      "--color-line-strong",
      "--color-accent",
      "--color-danger",
      "--color-highlight-pink",
      "--color-odd",
      "--text-13",
      "--radius-sm",
    ]);
  });

  it("reads declarations in minified text", () => {
    expect(customProperties(":root{--space-1:4px;--space-2:8px}")).toEqual(["--space-1", "--space-2"]);
  });

  it("does not count a name that is only used", () => {
    expect(customProperties(".x{color:var(--color-ink)}")).toEqual([]);
  });
});

describe("withPrefix", () => {
  it("keeps the names that start with the prefix", () => {
    expect(withPrefix(customProperties(CSS), "--text-")).toEqual(["--text-13"]);
  });
});

describe("groupColours", () => {
  it("groups colour tokens by use and keeps the rest under Other", () => {
    const groups = groupColours(customProperties(CSS));
    expect(groups.map((g) => g.title)).toEqual(["Surface", "Ink", "Line", "Accent", "State", "Highlight", "Other"]);
    expect(groups.find((g) => g.title === "Line")?.names).toEqual(["--color-line-strong"]);
    expect(groups.find((g) => g.title === "Other")?.names).toEqual(["--color-odd"]);
  });

  it("leaves out empty groups and non-colour tokens", () => {
    expect(groupColours(["--radius-sm", "--color-ink"])).toEqual([{ title: "Ink", names: ["--color-ink"] }]);
  });
});

describe("accentsIn", () => {
  it("lists each accent once, whichever quotes and theme it sits under", () => {
    expect(accentsIn(CSS)).toEqual(["violet", "green"]);
  });
});

describe("zIndexes", () => {
  it("lists the numbers smallest first, then tokens", () => {
    expect(zIndexes(CSS)).toEqual(["5", "40", "var(--z-menu)"]);
  });

  it("is empty when the stylesheet sets none", () => {
    expect(zIndexes(".a{color:red}")).toEqual([]);
  });
});
