import { Schema } from "@milkdown/kit/prose/model";
import { describe, expect, it } from "vitest";

import { matchNear } from "./near";

const schema = new Schema({ nodes: { doc: { content: "p+" }, p: { content: "text*" }, text: {} } });
const page = (...lines: string[]) => schema.node("doc", null, lines.map((line) => schema.node("p", null, line ? [schema.text(line)] : [])));

describe("the words of a search in the sentence that was found", () => {
  const doc = page("A tent first.", "The blue tent, and pegs.", "Pegs alone.");

  it("are found there and not where they first stand", () => {
    const at = matchNear(doc, ["tent"], "…**blue** tent, and")!;
    expect(at.query).toBe("tent");
    expect(doc.textBetween(at.from, at.from + 4)).toBe("tent");
    expect(at.from).toBeGreaterThan(15);
  });

  it("are the first ones that stand in it", () => {
    expect(matchNear(doc, ["blue", "pegs"], "Pegs alone.")?.query).toBe("pegs");
  });

  it("are found in their own line of a longer paragraph", () => {
    const long = page("One tent here, a second tent there, and a third tent.");
    expect(matchNear(long, ["tent"], "a second tent there")?.from).toBe(25);
  });

  it("are nowhere when the sentence has gone", () => {
    expect(matchNear(doc, ["tent"], "A red tent")).toBeNull();
    expect(matchNear(doc, ["tent"], "…")).toBeNull();
  });
});
