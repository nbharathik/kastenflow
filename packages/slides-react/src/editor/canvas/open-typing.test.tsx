// Words typed in an open text box or table cell are in the deck when the editor saves or closes, without the box being left first:
// Save now, closing the tab, quitting and switching vault all go through `flush` or `dispose`.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { installDomShims } from "../../text/test-support.ts";
import { table, textBox } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { SlideCanvas } from "./SlideCanvas.tsx";

afterEach(cleanup);

beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
  installDomShims();
});

async function open() {
  const host = new MemoryHost();
  const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  session.slides.add({ layout: "blank" });
  const view = render(<SlideCanvas session={session} ui={ui} />);
  /** Every run of words in the last saved deck, one after the other (the file is the deck as JSON). */
  const saved = (): string => [...(host.saved ?? "").matchAll(/"t": "([^"]*)"/g)].map((m) => m[1]).join("|");
  return { session, ui, host, view, saved };
}

describe("a text box that is open", () => {
  it("is saved by flush, with the words typed so far, and stays open", async () => {
    const { session, ui, saved } = await open();
    const [id] = session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 56 }, "One")]) as [string];
    await act(() => session.flush());
    act(() => session.startEditing(id));
    act(() => ui.state.text!.insertText(" two and three"));
    expect(saved()).not.toContain("two and three");

    await act(() => session.flush());

    expect(saved()).toContain("One two and three");
    expect(session.state.editing).toBe(id);
    // Typing goes on after it: the next save has that too.
    act(() => ui.state.text!.insertText(" four"));
    await act(() => session.flush());
    expect(saved()).toContain("One two and three four");
  });

  it("is saved when the editor is disposed", async () => {
    const { session, ui, saved } = await open();
    const [id] = session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 56 }, "One")]) as [string];
    await act(() => session.flush());
    act(() => session.startEditing(id));
    act(() => ui.state.text!.insertText(" words before closing"));

    await act(() => session.dispose());

    expect(saved()).toContain("One words before closing");
  });
});

describe("a table cell that is open", () => {
  const openCell = (view: ReturnType<typeof render>) => {
    // A double click on the middle cell of a 3 x 3 table at (100, 100), 300 by 150.
    fireEvent.doubleClick(view.container.querySelector(".ks-page")!, { clientX: 250, clientY: 175 });
  };

  it("is saved by flush", async () => {
    const { session, ui, view, saved } = await open();
    session.elements.insert([table(3, 3, { x: 100, y: 100, w: 300, h: 150 })]);
    session.select([]);
    await act(() => session.flush());
    openCell(view);
    expect(session.state.cells).not.toBeNull();
    act(() => ui.state.text!.insertText("cell words"));
    expect(saved()).not.toContain("cell words");

    await act(() => session.flush());

    expect(saved()).toContain("cell words");
  });

  it("is saved when the editor is disposed", async () => {
    const { session, ui, view, saved } = await open();
    session.elements.insert([table(3, 3, { x: 100, y: 100, w: 300, h: 150 })]);
    session.select([]);
    await act(() => session.flush());
    openCell(view);
    act(() => ui.state.text!.insertText("cell words at close"));

    await act(() => session.dispose());

    expect(saved()).toContain("cell words at close");
  });
});
