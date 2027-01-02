import { describe, expect, it } from "vitest";

import { metaFor } from "../../workspace/preview/note-meta";
import { resolverFor } from "./resolver";

const note = metaFor("projects/garden/pages/beds.md", "# Beds\n", 0);
const resolver = resolverFor(note, [note], { decks: [], boards: [], diagrams: [], databases: [] }, () => null);

describe("a file named in double brackets", () => {
  it("is a picture in assets/ by its name alone, and lies where it says with a folder", () => {
    expect(resolver.wiki("My photo.PNG", "")).toMatchObject({ to: "file", kind: "picture", path: "assets/My photo.PNG" });
    expect(resolver.wiki("assets/2024/photo.png", "")).toMatchObject({ kind: "picture", path: "assets/2024/photo.png" });
    expect(resolver.wiki("../../../assets/photo.png", "")).toMatchObject({ kind: "picture", path: "assets/photo.png" });
  });

  it("is nothing else than it was: a diagram's picture is the diagram", () => {
    expect(resolver.wiki("Flow.drawio.svg", "")).toMatchObject({ kind: "diagram", path: "Flow.drawio.svg" });
    expect(resolver.wiki("paper.pdf", "")).toMatchObject({ kind: "pdf", path: "paper.pdf" });
  });
});
