// The "/" list of a text box: when it opens, what it takes out of the words, and that one undo gives back the slide as it was.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { installDomShims } from "../../text/test-support.ts";
import { SlideCanvas } from "../canvas/SlideCanvas.tsx";
import { Dialogs, preloadDialogs } from "../dialogs/Dialogs.tsx";
import { MemoryHost } from "../memory-host.ts";
import { addSlide } from "../new-slide.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { slashQuery } from "./model.ts";

afterEach(cleanup);

beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
  installDomShims();
});

async function open(layout?: string) {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  await preloadDialogs();
  const view = render(
    <>
      <SlideCanvas session={session} ui={ui} />
      <Dialogs session={session} ui={ui} />
    </>,
  );
  act(() => void addSlide(session, ui, layout ? { layout } : {}));
  const stage = view.container.querySelector<HTMLElement>(".ks-stage")!;
  const press = (key: string) => fireEvent.keyDown(view.container.querySelector(".ks-text-editing") ?? stage, { key, keyCode: { Tab: 9, Enter: 13, Escape: 27, ArrowDown: 40 }[key] ?? 0 });
  const write = (words: string) => act(() => ui.state.text!.insertText(words));
  const slot = (role: string) => session.slide.elements.find((e) => e.placeholder === role)!;
  const words = (role: string) => {
    const element = slot(role);
    return element?.type === "text" ? element.text.paragraphs.map((p) => p.runs.map((r) => r.t).join("")).join("/") : null;
  };
  const rows = () => screen.queryAllByRole("option").map((row) => row.textContent);
  /** The window of the chart that was asked for: its "Insert" puts the chart on the slide. */
  const insert = () => fireEvent.click(screen.getByRole("button", { name: "Insert" }));
  return { session, ui, press, write, slot, words, rows, insert };
}

describe("what a slash asks for", () => {
  it("counts at the start of a line and after a space, and nowhere else", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("see /cha")).toBe("cha");
    expect(slashQuery("line\n/pie chart")).toBe("pie chart");
    for (const words of ["and/or", "https://a", "24/12", "/ no", "", null]) expect(slashQuery(words)).toBeNull();
  });
});

describe("the list", () => {
  it("puts a chart in the slot it was asked for in, and one undo gives the empty slot back", async () => {
    const { session, press, write, slot, rows, insert } = await open("title-body");
    act(() => session.select([slot("body").id]));
    const before = JSON.stringify(session.slide);
    press("/");
    expect(rows()[0]).toBe("Bulleted list");
    write("chart");
    expect(rows()[0]).toBe("Chart");
    press("Enter");
    expect(session.state.editing).toBeNull();
    expect(JSON.stringify(session.slide)).toBe(before);
    insert();
    expect(session.slide.elements.map((e) => [e.type, e.placeholder])).toEqual([["text", "title"], ["chart", "body"]]);
    act(() => session.undo());
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("keeps the words before the slash, and undo takes back the chart alone", async () => {
    const { session, press, write, slot, words, insert } = await open("title-body");
    act(() => session.startEditing(slot("body").id));
    write("Three points /chart");
    press("Enter");
    insert();
    expect(words("body")).toBe("Three points ");
    expect(session.slide.elements.map((e) => e.type)).toContain("chart");
    act(() => session.undo());
    expect(words("body")).toBe("Three points ");
    expect(session.slide.elements).toHaveLength(2);
  });

  it("takes away the line that held only the slash", async () => {
    const { session, press, write, slot, words, ui } = await open("title-body");
    act(() => session.startEditing(slot("body").id));
    write("One");
    press("Enter");
    write("/chart");
    expect(ui.state.text!.beforeCaret()).toBe("/chart");
    press("Enter");
    expect(words("body")).toBe("One");
  });

  it("sets the words themselves with the box open", async () => {
    const { session, press, write, slot, words } = await open("title-body");
    act(() => session.startEditing(slot("body").id));
    write("First /num");
    press("Enter");
    expect(session.state.editing).toBe(slot("body").id);
    write("still here");
    press("Escape");
    expect(words("body")).toBe("First still here");
    expect(slot("body")).toMatchObject({ text: { paragraphs: [{ list: "number" }] } });
  });

  it("leaves the slash in the words after Escape, and Enter to somebody who is only writing", async () => {
    const { session, press, write, slot, words, rows } = await open("title-body");
    act(() => session.startEditing(slot("body").id));
    write("a /cha");
    press("Escape");
    expect(rows()).toEqual([]);
    expect(session.state.editing).toBe(slot("body").id);
    write("rt");
    expect(rows()).toEqual([]);
    press("Escape");
    expect(words("body")).toBe("a /chart");
    act(() => session.startEditing(slot("body").id));
    write(" /zzz");
    expect(rows()).toEqual([]);
  });

  it("gives a blank slide back as it was when the chart is undone", async () => {
    const { session, press, write, insert } = await open();
    press("/");
    write("chart");
    press("Enter");
    insert();
    expect(session.slide.elements.map((e) => e.type)).toEqual(["chart"]);
    act(() => session.undo());
    expect(session.slide.elements).toEqual([]);
  });
});

describe("in a cell of a table", () => {
  it("offers what a cell holds and the lines beside it, and goes on writing in the cell", async () => {
    const { session, press, write, rows } = await open();
    const cell = (t: string) => ({ text: { paragraphs: [{ runs: [{ t }] }] } });
    let table = "";
    act(() => void ([table] = session.elements.insert([{ type: "table", id: "", x: 40, y: 40, w: 400, h: 80, columns: [200, 200], rows: [{ height: 40, cells: [cell("a"), cell("b")] }, { height: 40, cells: [cell("c"), cell("d")] }] } as never]) as [string]));
    act(() => session.startEditingCell({ table, anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } }));
    write(" /");
    expect(rows()).toContain("Bulleted list");
    expect(rows()).toContain("Insert row below");
    expect(rows()).not.toContain("Chart");
    write("row below");
    press("Enter");
    const now = session.slide.elements.find((e) => e.id === table)!;
    expect(now.type === "table" && now.rows.map((row) => row.cells[0]?.text.paragraphs[0]?.runs.map((r) => r.t).join("").trim())).toEqual(["a", "", "c"]);
    expect(session.state.editing).toBe(table);
  });
});

describe("in a box for code", () => {
  it("puts something else there while the box is empty, and is a slash after that", async () => {
    const { session, press, write, slot, rows, insert } = await open("code");
    act(() => session.startEditing(slot("code").id));
    write("/");
    expect(rows()).toContain("Chart");
    expect(rows()).not.toContain("Bulleted list");
    write("chart");
    press("Enter");
    insert();
    expect(session.slide.elements.map((e) => e.type)).toEqual(["text", "chart"]);
    act(() => session.undo());
    act(() => session.startEditing(slot("code").id));
    write("cd /");
    expect(rows()).toEqual([]);
  });
});

describe("an empty slide", () => {
  it("is empty: nothing to pick stands on it", async () => {
    await open();
    expect(screen.queryByRole("toolbar", { name: "Start from a layout" })).toBeNull();
  });
});
