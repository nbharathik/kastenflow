import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { highlightsIn } from "./highlight";

const editor = useTestEditor();
const marked = () => {
  const out: string[] = [];
  editor.doc.descendants((n) => void (n.marks.some((m) => m.type.name === "highlight") && out.push(n.isText ? n.text! : n.type.name)));
  return out;
};

describe("==words==", () => {
  it.each([
    ["a ==b c== d", ["==b c=="]],
    ["if a == b and c == d", []],
    ["==a== and ==b==", ["==a==", "==b=="]],
    ["=== a ===", []],
    ["== a==", []],
    ["a====b", []],
  ])("in %j", (line, found) => {
    expect(highlightsIn(line).map(({ from, to }) => line.slice(from, to))).toEqual(found);
  });

  it("are shown highlighted, with links and formatting in them, and written as they were", () => {
    const body = "One ==two **three** [[Plan]]== four\n\n- ==in a list==\n\n\\==not\\== and `==code==`\n";
    editor.open(body);
    expect(marked()).toEqual(["two ", "three", " ", "wiki_link", "in a list"]);
    editor.caret("One").type("Q");
    expect(editor.save()).toBe(body.replace("One", "QOne"));
  });

  it("are made by typing, and stay plain where they were taken back", () => {
    editor.open("").type("see ==this== now");
    expect(marked()).toEqual(["this"]);
    expect(editor.save()).toBe("see ==this== now\n");
    editor.open("").type("see ==this==").press("Backspace").type(" x");
    const saved = editor.save();
    editor.open(saved);
    expect(editor.doc.textContent).toBe("see ==this== x");
    expect(marked()).toEqual([]);
  });
});
