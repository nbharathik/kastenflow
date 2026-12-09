import { describe, expect, it } from "vitest";

import type { FrameHost } from "../generator/sandbox";
import { inputsOf, runForEditor } from "./host";

describe("saved scripts in the editor", () => {
  it("reads what a script declares in its leading comment lines and nowhere else", () => {
    const code = "// note: a table\n// @input rows asset assets/r.csv\n\n// @input page note notes/p.md\nreturn 1;\n// @input late asset assets/x.csv\n";
    expect(inputsOf(code)).toEqual([
      { name: "rows", kind: "asset", value: "assets/r.csv" },
      { name: "page", kind: "note", value: "notes/p.md" },
    ]);
  });

  it("reads a path with spaces in it, up to the end of the line", () => {
    expect(inputsOf("// @input page note notes/Q3 Review.md  \n// @input rows   asset   assets/my rows.csv\n")).toEqual([
      { name: "page", kind: "note", value: "notes/Q3 Review.md" },
      { name: "rows", kind: "asset", value: "assets/my rows.csv" },
    ]);
  });

  it("says which line has an input that is written wrong, instead of leaving it out", async () => {
    expect(() => inputsOf("// note: x\n// @input bad file x\n")).toThrow(/^Line 2: /);
    expect(() => inputsOf("// @input onlyname\n")).toThrow(/^Line 1: /);
    expect(() => inputsOf("// @input page note\n")).toThrow(/^Line 1: /);
    const host: FrameHost = {
      open: async () => {
        throw new Error("a frame must not be opened");
      },
    };
    const ran = await runForEditor({ read: async () => ({ text: "" }) as never }, "// note: x\n// @input bad file x\nreturn deck.done();", {}, host);
    expect(ran).toMatchObject({ ok: false, error: { line: 2 } });
    expect(JSON.stringify(ran)).toContain("// @input <name> asset");
  });

  it("runs a script in the sandbox in steps mode and answers with the slides it returned", async () => {
    const sent: unknown[] = [];
    const host: FrameHost = {
      async open(onMessage) {
        queueMicrotask(() => onMessage({ type: "ready" }));
        return {
          post(message) {
            sent.push(message);
            const id = (message as { id: string }).id;
            queueMicrotask(() => onMessage({ type: "result", id, svg: "", steps: JSON.stringify({ slides: [{ layout: "title-only" }] }), logs: ["one"], warnings: [] }));
          },
          close() {},
        };
      },
    };
    const ran = await runForEditor({ read: async () => ({ text: "" }) as never }, "return deck.done();", { accent1: "#2563eb" }, host);
    expect(ran).toMatchObject({ ok: true, steps: { slides: [{ layout: "title-only" }] }, logs: ["one"] });
    expect(sent[0]).toMatchObject({ type: "run", mode: "steps", code: "return deck.done();", theme: { accent1: "#2563eb" } });
  });

  it("says a missing input in words and runs nothing", async () => {
    const host: FrameHost = {
      open: async () => {
        throw new Error("a frame must not be opened");
      },
    };
    const failing = { read: async () => Promise.reject(new Error("There is no note there.")) };
    const ran = await runForEditor(failing as never, "// @input page note notes/none.md\nreturn deck.done();", {}, host);
    expect(ran).toMatchObject({ ok: false });
    expect(JSON.stringify(ran)).toContain("The input page could not be read");
  });
});
