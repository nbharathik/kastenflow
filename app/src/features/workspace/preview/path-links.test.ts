// The preview keeps links by path as the core does: the same cases as in
// crates/kasten-core/src/links/paths_tests.rs.

import { expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";
import { keepPaths, PathFiles } from "./path-links";

const NOTES = ["Trips/rome.md", "Trips/Day one.md", "library/hub.md"];
const other = (path: string) => ["Trips", "assets/a b.png", "sources/x.pdf"].includes(path);

function follow(body: string, to: string, was = "library/hub.md", now = was) {
  const moved = new Map([["Trips/rome.md", to]]);
  return keepPaths(body, new PathFiles(NOTES, other), new PathFiles(NOTES.map((n) => moved.get(n) ?? n), other), moved, was, now);
}

it.each([
  ["[r](../Trips/rome.md)", "Trips/my roma.md", "[r](../Trips/my%20roma.md)"],
  ["[r](<../Trips/rome.md>)", "Trips/my roma.md", "[r](<../Trips/my roma.md>)"],
  ["[r](../Trips/rome)", "Trips/roma.md", "[r](../Trips/roma)"],
  ["[r](/Trips/rome.md#a)", "library/rome.md", "[r](/library/rome.md#a)"],
  ["[r](Trips/rome.md) [n](rome.md)", "Trips/roma.md", "[r](Trips/roma.md) [n](roma.md)"],
  ["[r](../Trips/rome.md 't')", "library/rome.md", "[r](rome.md 't')"],
  ["[r]( ../Trips/rome.md )", "library/50% (x).md", "[r]( 50%25%20%28x%29.md )"],
  ["<a href='../Trips/rome.md'>", "Trips/it's & so.md", "<a href='../Trips/it%27s%20%26%20so.md'>"],
  ["[![p](../assets/a%20b.png)](../Trips/rome.md)", "Trips/a.md", "[![p](../assets/a%20b.png)](../Trips/a.md)"],
  ["[r]: ../Trips/rome.md\n", "Trips/a.md", "[r]: ../Trips/a.md\n"],
])("follows %s to %s", (was, to, now) => {
  expect(follow(was, to)).toBe(now);
});

it("takes the links of a page that moved along", () => {
  const text = "[d](Day%20one.md) [h](../library/hub.md) ![p](../assets/a%20b.png) [x](../sources/x.pdf#page=3)";
  const to = "projects/g/pages/rome.md";
  expect(follow(text, to, "Trips/rome.md", to)).toBe(
    "[d](../../../Trips/Day%20one.md) [h](../../../library/hub.md) ![p](../../../assets/a%20b.png) [x](../../../sources/x.pdf#page=3)",
  );
  expect(follow(text, "Trips/roma.md", "Trips/rome.md", "Trips/roma.md")).toBeNull();
});

it.each([
  "`[r](rome.md)` ``[r](rome.md) ` ``",
  "~~~\n[r](rome.md)\n~~~\n",
  "> ```\n> [r](rome.md)\n> ```\n",
  "Text\n\n    [r](rome.md)\n",
  "[^1]: rome.md\n",
  "[r](https://e.org/rome.md) [m](mailto:rome.md) [c](//e.org/rome.md) [h](#rome.md)",
  "[r](gone.md) [r](../../../rome.md) [r]() [r](",
])("leaves %j", (text) => {
  expect(follow(text, "Trips/roma.md", "Trips/Day one.md")).toBeNull();
});

it("follows a rename and a move in the vault, in the pages that link and in the page itself", async () => {
  const vault = new MemoryVault({
    "library/alpha.md": "---\ntitle: Alpha\n---\n[b](beta.md) ![p](../assets/p.png)\n",
    "library/beta.md": "---\ntitle: Beta\n---\n[a](alpha.md#x) and [[Alpha]]\n",
    "projects/garden/_project.md": "---\ntitle: Garden\ntype: project\n---\n",
  });
  await vault.rename("library/alpha.md", "New alpha");
  expect((await vault.read("library/beta.md")).text).toContain("[a](new-alpha.md#x) and [[New alpha]]");
  await vault.move("library/new-alpha.md", "garden");
  expect((await vault.read("library/beta.md")).text).toContain("[a](../projects/garden/pages/new-alpha.md#x) and [[New alpha]]");
  expect((await vault.read("projects/garden/pages/new-alpha.md")).text).toContain("[b](../../../library/beta.md) ![p](../../../assets/p.png)");
});
