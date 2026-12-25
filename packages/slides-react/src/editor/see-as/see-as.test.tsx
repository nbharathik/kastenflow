import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { runCommand } from "../commands/index.ts";
import { MemoryHost } from "../memory-host.ts";
import { seeAsItems } from "../menus/items-view.ts";
import { Workspace } from "../SlidesEditor.tsx";
import { EditorSession } from "../session/session.ts";
import { snapshotKey, snapshotOf } from "../ui-snapshot.ts";
import { EditorUi } from "../ui-state.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

async function open() {
  const session = new EditorSession(await newDeck("Looks"), new MemoryHost(), { saveDelay: 60_000 });
  const ui = new EditorUi();
  render(<Workspace session={session} ui={ui} />);
  return { session, ui };
}
const centre = () => document.querySelector<HTMLElement>(".ks-center")!;
const chip = (name: RegExp) => screen.queryByRole("button", { name });

describe("See it as", () => {
  it("lays a look on the slide, names it on a chip, says it once, and changes nothing else", async () => {
    const { session, ui } = await open();
    const [text, kept] = [session.core.save(), snapshotKey(snapshotOf(session, ui))];
    await act(() => runCommand("view.see-greyscale", { session, ui }));
    expect(centre().dataset.seeAs).toBe("greyscale");
    expect(centre().style.getPropertyValue("--ks-see-as")).toBe("grayscale(1)");
    expect(screen.getAllByText("The slide is shown in greyscale")).toHaveLength(1);
    expect(session.core.save()).toBe(text);
    // Nothing of it is kept for the next time the deck opens.
    expect(snapshotKey(snapshotOf(session, ui))).toBe(kept);
    fireEvent.click(chip(/^Greyscale/)!);
    expect(centre().dataset.seeAs).toBeUndefined();
    expect(chip(/^Greyscale/)).toBeNull();
    expect(document.activeElement?.className).toContain("ks-stage");
  });

  it("has the filter for red-green blindness in the page while it is on", async () => {
    const { ui } = await open();
    act(() => ui.setSeeAs("red-green"));
    const id = /#([^)]+)/.exec(centre().style.getPropertyValue("--ks-see-as"))?.[1];
    expect(document.getElementById(id!)?.tagName.toLowerCase()).toBe("filter");
  });

  it("makes the slide small from the back row, gives its size back after, and ends when another size is chosen", async () => {
    const { session, ui } = await open();
    act(() => ui.setZoom(1.5));
    await act(() => runCommand("view.see-back-row", { session, ui }));
    expect(ui.state.zoom).toBeLessThan(0.4);
    act(() => ui.setSeeAs("pale"));
    expect(ui.state.zoom).toBe(1.5);
    act(() => ui.setSeeAs("back-row"));
    act(() => ui.setZoom(1));
    expect(ui.state).toMatchObject({ zoom: 1, seeAs: null });
  });

  it("is in the menu with the one in use checked, and choosing that one again takes it off", async () => {
    const { session, ui } = await open();
    act(() => ui.setSeeAs("pale"));
    expect(seeAsItems({ session, ui }).map((row) => [row.label, row.checked])).toEqual([["Greyscale", false], ["Red-green colour blindness", false], ["Pale projector", true], ["From the back row", false]]);
    await act(() => runCommand("view.see-pale", { session, ui }));
    expect(ui.state.seeAs).toBeNull();
  });
});
