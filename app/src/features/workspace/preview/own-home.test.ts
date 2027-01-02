// One page of a vault can be Home: what is made out of it is a page, as the core makes it (`not_home` in kasten-core).

import { expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";
import { notHome } from "./memory-nesting";

const HOME = "---\nid: a\ntitle: My Home\nprops:\n  home: true\n  status: Draft\n---\n![[#view:Today]]\n";

it("makes a copy and a template of the page that is Home without that", async () => {
  const vault = new MemoryVault({ "library/home.md": HOME });
  const copy = await vault.duplicate("library/home.md");
  expect(copy.meta.props).toEqual({ status: "Draft" });
  expect(copy.text.endsWith("---\n![[#view:Today]]\n")).toBe(true);
  const template = await vault.saveAsTemplate("library/home.md", "Dashboard");
  expect(template.meta.props).not.toHaveProperty("home");
  expect((await vault.read("library/home.md")).text).toBe(HOME);
});

it("leaves every other page as it is, line for line", () => {
  for (const prefix of ["---\ntitle: A\n---\n", "---\r\ntitle: A\r\nprops:\r\n  home: yes, mine\r\n---\r\n", ""]) expect(notHome(prefix, "\n")).toBe(prefix);
  // With nothing else in them the properties go whole.
  expect(notHome("---\ntitle: A\nprops:\n  home: true\n---\n", "\n")).toBe("---\ntitle: A\n---\n");
});
