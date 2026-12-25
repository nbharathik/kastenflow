import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import { pageOfHref } from "./page-href";

const notes = ["library/rome.md", "library/old town.md", "inbox/idea.md"].map((path) => ({ path }) as NoteMeta);
const to = (href: string, from = "inbox/idea.md") => pageOfHref(href, from, notes)?.path ?? null;

describe("an ordinary Markdown link to a page", () => {
  it("finds the page from where the link stands", () => {
    expect(to("../library/rome.md")).toBe("library/rome.md");
    expect(to("rome.md#streets", "library/x.md")).toBe("library/rome.md");
    expect(to("/library/old%20town.md")).toBe("library/old town.md");
  });

  it("leaves the web, files, missing pages and ways out of the vault alone", () => {
    for (const href of ["https://example.com/rome.md", "//example.com/rome.md", "../library/rome.pdf", "../library/paris.md", "../../library/rome.md", "#top", "../100%.md"])
      expect(to(href)).toBeNull();
  });
});
