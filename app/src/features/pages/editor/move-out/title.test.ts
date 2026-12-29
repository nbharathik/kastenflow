import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { topLevel } from "../milkdown-codec";
import { titleOfBlocks } from "./title";

const editor = useTestEditor();
const title = (body: string) => titleOfBlocks(topLevel(editor.open(body).doc));

describe("the title of a page made from blocks", () => {
  it("is the first heading, else the first words, without marks", () => {
    expect(title("Lead\n\n## The **big** plan #1\n\nText\n")).toBe("The big plan 1");
    expect(title("- [ ] Ask *Ada* about [[Trip|the trip]]\n- b\n")).toBe("Ask Ada about the trip");
    expect(title("---\n")).toBe("New page");
  });

  it("is short, and ends with a whole word", () => {
    const long = title("The quick brown fox jumps over the lazy dog, and then it goes home again\n");
    expect(long).toBe("The quick brown fox jumps over the lazy dog, and then it");
    expect(title(`${"x".repeat(200)}\n`)).toHaveLength(60);
  });
});
