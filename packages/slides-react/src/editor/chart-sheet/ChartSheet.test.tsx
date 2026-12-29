import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { ChartChangesDialog } from "./ChartChangesDialog.tsx";
import { ChartSheetLayer } from "./ChartSheetLayer.tsx";
import { type ChartElement, sheetOf } from "./state.ts";

afterEach(cleanup);

const CHART = { type: "chart", id: "", kind: "bar", categories: ["Q1", "Q2"], series: [{ name: "A", values: [12, 19] }], x: 60, y: 60, w: 500, h: 300 } as Element;

async function setup(extra: Partial<Element> = {}) {
  const host = new MemoryHost();
  const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
  const ui = new EditorUi();
  session.slides.add({ layout: "blank" });
  const [id = ""] = session.elements.insert([{ ...CHART, ...extra } as Element]);
  const heard: string[] = [];
  render(
    <div className="ks-editor" onKeyDown={(event) => heard.push(event.key)} onPaste={() => heard.push("paste")}>
      <div className="ks-stage" tabIndex={0} data-testid="stage">
        <ChartSheetLayer session={session} ui={ui} zoom={1} />
      </div>
    </div>,
  );
  const chart = () => session.elements.find([id])[0] as ChartElement;
  return { session, ui, host, id, heard, chart };
}

const cell = () => document.activeElement as HTMLInputElement;
const key = (name: string, more = {}) => fireEvent.keyDown(cell(), { key: name, ...more });

it("opens with the first number picked, follows the keys, and gives the focus back to the slide", async () => {
  const { session, id, heard, chart } = await setup();
  screen.getByTestId("stage").focus();
  act(() => sheetOf(session).open(id));
  await screen.findByRole("grid", { name: "Numbers" });
  expect(cell().getAttribute("aria-label")).toBe("A, Q1");
  fireEvent.change(cell(), { target: { value: "30" } });
  expect(chart().series[0]?.values).toEqual([30, 19]);
  key("Enter");
  expect(cell().getAttribute("aria-label")).toBe("A, Q2");
  key("ArrowUp");
  key("ArrowLeft");
  expect(cell().value).toBe("Q1");
  key("Tab");
  fireEvent.change(cell(), { target: { value: "many" } });
  key("Escape");
  // The cell is closed, the words stay and are said to be no number; the chart has the number it had.
  expect(cell().value).toBe("many");
  expect(cell().getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("status").textContent).toContain("“many” is not a number");
  expect(chart().series[0]?.values).toEqual([30, 19]);
  key("z", { ctrlKey: true });
  expect(chart().series[0]?.values).toEqual([12, 19]);
  fireEvent.paste(cell(), { clipboardData: { getData: (type: string) => (type === "text/plain" ? "1\n2\n3" : "") } });
  expect(chart().series[0]?.values).toEqual([1, 2, 3]);
  key("Escape");
  expect(screen.queryByRole("grid")).toBeNull();
  await act(async () => {});
  expect(document.activeElement).toBe(screen.getByTestId("stage"));
  // Nothing of it reached the slide.
  expect(heard).toEqual([]);
});

it("leaves the focus on the slide when it comes back after a drag", async () => {
  const { session, ui, id } = await setup();
  act(() => sheetOf(session).open(id));
  await screen.findByRole("grid", { name: "Numbers" });
  cleanup();
  render(<div className="ks-stage" tabIndex={0} data-testid="stage" />);
  screen.getByTestId("stage").focus();
  render(<ChartSheetLayer session={session} ui={ui} zoom={1} />);
  await screen.findByRole("grid", { name: "Numbers" });
  expect(document.activeElement).toBe(screen.getByTestId("stage"));
});

it("says that the page is gone, offers no update, and leaves the chart alone", async () => {
  const { session, ui, host, chart } = await setup({ source: { page: "gone.md", title: "Scores", kind: "table", columns: ["Team", "A"] } } as Partial<Element>);
  Object.assign(host, { readPage: async () => undefined });
  const before = chart();
  render(<ChartChangesDialog session={session} ui={ui} onClose={() => {}} />);
  expect((await screen.findByRole("alert")).textContent).toContain("“Scores” cannot be found. The chart stays as it is.");
  expect((screen.getByRole("button", { name: "Update" }) as HTMLButtonElement).disabled).toBe(true);
  expect(chart()).toBe(before);
});
