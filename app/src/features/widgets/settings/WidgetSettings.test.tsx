// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useMemo, useState } from "react";
import { afterEach, expect, it } from "vitest";

import { change } from "../model/change";
import { KINDS, infoOf } from "../model/table";
import type { WidgetHost } from "../view/host";
import { putIn } from "./FormulaInput";
import { partName, settingName } from "./label";
import { WidgetSettings } from "./WidgetSettings";

afterEach(cleanup);

let now = "";
function Kept({ first }: { first: string }) {
  const [source, setSource] = useState(() => (now = first));
  const host = useMemo<WidgetHost>(() => {
    const write = (next: string) => setSource((now = next));
    return { place: "page", editable: true, pagePath: null, pageBody: () => "", source: () => now, change: (path, changes) => write(change(now, path, changes)), replace: write };
  }, []);
  return <WidgetSettings source={source} path={[]} host={host} />;
}

it("changes only the value that is changed", () => {
  const first = "# my slider\r\nslider: Rate\r\n  Value:  3.5\r\n  odd: kept\r\n  max: 12\r\n";
  render(<Kept first={first} />);
  fireEvent.change(screen.getByLabelText("Largest"), { target: { value: "15" } });
  expect(now).toBe(first.replace("12", "15"));
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Interest" } });
  expect(now).toBe(first.replace("12", "15").replace("Rate", "Interest"));
});

it("keeps ticks with their steps when a step is removed", () => {
  render(<Kept first={"steps: Trip\nstep: Book\nstep: Pack\nstep: Go\ndone: 1, 3"} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove Pack" }));
  expect(now).toBe("steps: Trip\nstep: Book\nstep: Go\ndone: 1, 2");
});

it("writes a new entry once something is typed in it", () => {
  const first = "steps: Trip\nstep: Book";
  render(<Kept first={first} />);
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(now).toBe(first);
  const field = screen.getByLabelText("Steps, 2");
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: "Pack" } });
  expect(now).toBe(`${first}\nstep: Pack`);
  expect(document.activeElement).toBe(field);
});

it("picks, moves and removes a part", () => {
  render(<Kept first={"box: Sums\n- slider: Price\n  value: 20\n- text: Words\n"} />);
  fireEvent.click(screen.getByRole("button", { name: "Move Price down" }));
  expect(now).toBe("box: Sums\n- text: Words\n- slider: Price\n  value: 20\n");
  // The moved part stays the picked one.
  fireEvent.change(screen.getByLabelText("Largest"), { target: { value: "50" } });
  expect(now).toContain("  max: 50\n");
  fireEvent.click(screen.getByRole("button", { name: "Remove Words" }));
  expect(now).not.toContain("Words");
});

it("offers the names of the other parts in a formula and says what is wrong with it", () => {
  render(<Kept first={"box\n- slider: Price\n- sum: Total\n  formula: prise * 2"} />);
  fireEvent.click(screen.getByRole("button", { name: /^Total/ }));
  expect(document.querySelector(".is-problem")?.textContent).toContain("prise");
  expect(screen.getByRole("button", { name: "price" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Formula"), { target: { value: "price * 2" } });
  expect(document.querySelector<HTMLElement>(".is-problem")!.hidden).toBe(true);
});

it("puts a name in where the caret is", () => {
  expect(putIn("a * 2", "price", 0, 1)).toEqual({ text: "price * 2", caret: 5 });
  expect(putIn("a", "price", 1, 1)).toEqual({ text: "a price", caret: 7 });
});

it("has plain words for every part and setting", () => {
  for (const kind of KINDS) {
    expect(partName(kind)).toMatch(/^[A-Z]/);
    for (const key of Object.keys(infoOf(kind)!.settings)) expect(settingName(key, kind)).toMatch(/^[A-Z][^_]*$/);
  }
});
