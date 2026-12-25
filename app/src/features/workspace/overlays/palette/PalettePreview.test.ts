import { describe, expect, it } from "vitest";

import { startOf } from "./PalettePreview";

describe("the start of a page beside the palette's list", () => {
  it("leaves out the properties and joins the lines of a paragraph", () => {
    expect(startOf("---\ntitle: Kiln\n---\n\n# Firing\nStoneware is\nfired hot.\n\n- one\n- two\n  and more\n")).toBe("# Firing\nStoneware is fired hot.\n\n- one\n- two and more");
  });

  it("leaves code as it is, and shows a callout by its title", () => {
    expect(startOf("```\na\nb\n```\nafter\nthat")).toBe("```\na\nb\n```\nafter that");
    expect(startOf("> [!info] Good to know\n> It is hot.")).toBe("> **Good to know**\n> It is hot.");
  });
});
