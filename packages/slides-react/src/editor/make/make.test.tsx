// The window a chart, a formula and the others are made in: it opens on its choice or its first field, the slide stays as it is until
// "Insert", and that is one step of undo.

import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { mountDialogs } from "../dialogs/test-kit.tsx";
import { textBox } from "../factory.ts";
import { BLOCKS } from "../ideas/blocks.ts";
import { insertBlock } from "../ideas/apply.ts";
import { addMermaid } from "../media/mermaid.ts";
import { DIAGRAMS } from "./diagrams.tsx";
import { FORMULAS, withFormula } from "./formulas.ts";
import type { MakeAsked } from "./kinds.ts";
import { PART_WORDS } from "./part-words.ts";

afterEach(cleanup);

type Kit = Awaited<ReturnType<typeof mountDialogs>>;
type Of<T extends Element["type"]> = Extract<Element, { type: T }>;
const open = (make: MakeAsked, elements: Element[] = []) => mountDialogs({ make, elements });
const on = (kit: Kit): Element[] => kit.session.slide.elements;
const last = <T extends Element["type"]>(kit: Kit): Of<T> => on(kit).at(-1) as Of<T>;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const insert = () => fireEvent.click(button("Insert"));
const choice = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

const EVERY: [MakeAsked, string][] = [
  [{ kind: "chart" }, "chart"],
  [{ kind: "table" }, "table"],
  [{ kind: "code" }, "code"],
  [{ kind: "math" }, "math"],
  [{ kind: "chat" }, "chat"],
  [{ kind: "token-probs" }, "token-probs"],
  [{ kind: "card-grid" }, "card-grid"],
  [{ kind: "timer" }, "timer"],
  [{ kind: "qr" }, "qr"],
  [{ kind: "mermaid" }, "group"],
  [{ kind: "block", block: "timeline" }, "group"],
];

describe("the window something new is made in", () => {
  it.each(EVERY)("shows %o without touching the slide, and puts it there with Insert, selected, as one step of undo", async (make, made) => {
    const kit = await open(make);
    const steps = kit.session.stepLog.length;
    const window = screen.getByRole("dialog");
    expect(window.contains(document.activeElement)).toBe(true);
    expect(within(window).getByRole("img", { name: /as it will look/ })).toBeTruthy();
    expect(on(kit)).toHaveLength(0);
    insert();
    expect(kit.ui.state.dialog).toBeNull();
    expect(on(kit).map((element) => element.type)).toEqual([made]);
    expect(kit.session.state.selection).toEqual([on(kit)[0]?.id]);
    expect(kit.session.stepLog).toHaveLength(steps + 1);
    expect(kit.errors).toEqual([]);
    act(() => {
      kit.session.stopEditing();
      kit.session.undo();
    });
    expect(on(kit)).toHaveLength(0);
  });

  it("is left with Escape or Cancel, and nothing is on the slide", async () => {
    const kit = await open({ kind: "chart" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(kit.ui.state.dialog).toBeNull();
    act(() => kit.ui.openMake({ kind: "code" }));
    // Escape leaves the field first, so that what was written is not lost by one key too many.
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Code" }), { key: "Escape" });
    expect(kit.ui.state.dialog).toBe("make");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(kit.ui.state.dialog).toBeNull();
    expect(on(kit)).toHaveLength(0);
  });

  it("does not close on a click beside it, which would throw away what was written", async () => {
    const kit = await open({ kind: "code" });
    const around = document.querySelector(".ks-scrim")!;
    fireEvent.pointerDown(around);
    fireEvent.mouseDown(around);
    fireEvent.click(around);
    expect(kit.ui.state.dialog).toBe("make");
  });

  it("inserts with Enter on a choice, and with Ctrl+Enter out of a field", async () => {
    const kit = await open({ kind: "chart", chart: "line" });
    expect(document.activeElement).toBe(choice("Line"));
    fireEvent.keyDown(choice("Line"), { key: "Enter" });
    expect(last<"chart">(kit).kind).toBe("line");
    act(() => kit.ui.openMake({ kind: "code" }));
    const code = screen.getByRole("textbox", { name: "Code" });
    type(code, "let a = 1;");
    fireEvent.keyDown(code, { key: "Enter" });
    expect(kit.ui.state.dialog).toBe("make");
    fireEvent.keyDown(code, { key: "Enter", ctrlKey: true });
    expect(last<"code">(kit).code).toBe("let a = 1;");
  });
});

describe("a chart", () => {
  it("offers nine kinds, each with an example of its own, and takes its title along", async () => {
    const kit = await open({ kind: "chart" });
    expect(within(screen.getByRole("radiogroup", { name: "Kind of chart" })).getAllByRole("radio")).toHaveLength(9);
    expect(choice("Bars").checked).toBe(true);
    fireEvent.click(choice("Doughnut"));
    type(screen.getByRole("textbox", { name: "Chart title" }), "Where the time goes");
    insert();
    expect(last<"chart">(kit)).toMatchObject({ type: "chart", kind: "pie", title: "Where the time goes" });
    expect(last<"chart">(kit).spec?.innerRadius).toBeGreaterThan(0);
    // No colours are fixed: the theme's accents are used in turn, so a new theme recolours the chart.
    expect(last<"chart">(kit).series.every((series) => !series.color)).toBe(true);
  });

  it("is opened on the kind that was asked for", async () => {
    const kit = await open({ kind: "chart", chart: "pie" });
    expect(choice("Pie").checked).toBe(true);
    insert();
    expect(last<"chart">(kit).kind).toBe("pie");
  });
});

describe("code, a formula and the others that are filled in", () => {
  it("cannot be put on the slide while it is empty", async () => {
    await open({ kind: "code" });
    expect(button("Insert").disabled).toBe(false);
    type(screen.getByRole("textbox", { name: "Code" }), "  ");
    expect(button("Insert").disabled).toBe(true);
    type(screen.getByRole("textbox", { name: "Code" }), "x");
    expect(button("Insert").disabled).toBe(false);
  });

  it("starts a formula from one of nine, and puts a picked one behind what was written", async () => {
    const kit = await open({ kind: "math" });
    expect(choice("Equation").checked).toBe(true);
    fireEvent.click(choice("Fraction"));
    const field = screen.getByRole("textbox", { name: "LaTeX" }) as HTMLTextAreaElement;
    expect(field.value).toBe("\\frac{a}{b}");
    type(field, "y = x +");
    expect(FORMULAS.every((formula) => !choice(formula.label).checked)).toBe(true);
    fireEvent.blur(field);
    fireEvent.click(choice("Root"));
    expect(field.value).toBe("y = x + \\sqrt{x^2 + y^2}");
    insert();
    expect(last<"math">(kit).latex).toBe("y = x + \\sqrt{x^2 + y^2}");
    expect(withFormula("  ", "sum")).toBe("\\sum_{i=1}^{n} x_i");
  });

  it("starts a QR code from the web address the slide links to, and from an example when it links to none", async () => {
    const holds = () => (screen.getByRole("textbox", { name: "QR code holds" }) as HTMLTextAreaElement).value;
    await open({ kind: "qr" });
    expect(holds()).toBe("https://example.com");
    cleanup();
    const kit = await open({ kind: "qr" }, [{ ...textBox({ x: 40, y: 40, w: 200, h: 40 }, "Docs"), link: "https://example.org/docs" } as Element]);
    expect(holds()).toBe("https://example.org/docs");
    insert();
    expect(last<"qr">(kit).data).toBe("https://example.org/docs");
  });
});

describe("a ready-made part", () => {
  const plain = (element: Element): unknown => JSON.parse(JSON.stringify(element, (key, value: unknown) => (key === "id" ? undefined : value)));

  it("starts with the words the engine gives it", async () => {
    for (const { kind } of BLOCKS) {
      const kit = await mountDialogs();
      act(() => void insertBlock(kit.session, kind));
      const own = plain(on(kit)[0]!);
      act(() => kit.session.undo());
      act(() => void insertBlock(kit.session, kind, PART_WORDS[kind].starter));
      expect(plain(on(kit)[0]!), kind).toEqual(own);
      cleanup();
    }
  });

  it("takes its words, more entries up to what fits, and keeps what was written for each part", async () => {
    const kit = await open({ kind: "block", block: "steps" });
    expect(choice("Steps").checked).toBe(true);
    type(screen.getByRole("textbox", { name: "Name of step 1" }), "Collect");
    fireEvent.click(button("Add step"));
    fireEvent.click(button("Add step"));
    expect(button("Add step").disabled).toBe(true);
    fireEvent.click(choice("Key number"));
    type(screen.getByRole("textbox", { name: "Number" }), "93 %");
    fireEvent.click(choice("Steps"));
    expect((screen.getByRole("textbox", { name: "Name of step 1" }) as HTMLInputElement).value).toBe("Collect");
    fireEvent.click(choice("Key number"));
    insert();
    expect(JSON.stringify(last(kit))).toContain("93 %");
    expect(JSON.stringify(last(kit))).not.toContain("Collect");
  });

  it("keeps one entry, and a 2 by 2 its four", async () => {
    await open({ kind: "block", block: "comparison" });
    fireEvent.click(button("Remove side 2"));
    expect(button("Remove side 1").disabled).toBe(true);
    fireEvent.click(choice("2 by 2"));
    expect(screen.queryByRole("button", { name: /^(Add|Remove) field/ })).toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(8);
  });
});

describe("a diagram written as Mermaid text", () => {
  const text = () => screen.getByRole("textbox", { name: "Mermaid text" }) as HTMLTextAreaElement;

  it("starts from one of four, says what is wrong in the engine's words, and keeps the last good drawing meanwhile", async () => {
    const kit = await open({ kind: "mermaid" });
    fireEvent.click(choice("Cycle"));
    expect(text().value).toBe(DIAGRAMS.cycle.source);
    type(text(), "sequenceDiagram\n  A->>B: hi");
    expect(button("Insert").disabled).toBe(true);
    expect(document.querySelector(".ks-sp-hint.is-error")?.textContent).toBeTruthy();
    expect(screen.getByRole("img", { name: /as it will look/ })).toBeTruthy();
    type(text(), "flowchart LR\n  A[One] --> B[Two]");
    insert();
    expect(JSON.stringify(last(kit))).toContain("Two");
  });

  it("is edited in the same window, where the button says Update", async () => {
    const kit = await mountDialogs();
    act(() => void addMermaid(kit.session, DIAGRAMS.process.source));
    const { id } = on(kit)[0]!;
    act(() => kit.ui.openMake({ kind: "mermaid", edit: true }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(text().value).toBe(DIAGRAMS.process.source);
    type(text(), "flowchart LR\n  A[Collect] --> B[Publish]");
    fireEvent.click(button("Update"));
    expect(on(kit).map((element) => element.id)).toEqual([id]);
    expect(JSON.stringify(on(kit)[0])).toContain("Publish");
  });
});
