// A page only to read shows its text and what changed, and nothing in it can be written.

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ReadPage, type ReadHandle } from "./ReadPage";

afterEach(cleanup);

it("cannot be written in, steps through its changes and takes a new text in the same editor", async () => {
  let handle: ReadHandle | null = null;
  const onReady = (next: ReadHandle | null) => void (handle = next);
  const page = render(<ReadPage body={"One new line.\n\nTwo.\n\n- [ ] Three\n"} against={"One old line.\n\nTwo.\n"} onReady={onReady} />);
  await waitFor(() => expect(handle).not.toBeNull());
  const { view } = handle!;
  expect([view.editable, handle!.count, handle!.current]).toEqual([false, 2, -1]);
  handle!.next();
  handle!.next();
  expect(handle!.current).toBe(1);
  handle!.next();
  expect(handle!.current).toBe(0);
  const { doc } = view.state;
  view.dispatch(view.state.tr.insertText("x", 1));
  page.container.querySelector<HTMLElement>(".label.unchecked")!.click();
  expect(view.state.doc).toBe(doc);
  expect(handle!.blockAt(page.container.querySelector("ins")!)).toEqual({ text: "One new line." });
  expect(handle!.blockAt(page.container.querySelector(".list-item p")!)).toEqual({ text: "- [ ] Three" });

  page.rerender(<ReadPage body={"Another text.\n"} against={null} onReady={onReady} />);
  await waitFor(() => expect(view.dom.textContent).toBe("Another text."));
  expect([handle!.view === view, handle!.count, view.dom.querySelectorAll("ins, del, .changes-block").length]).toEqual([true, 0, 0]);
  page.unmount();
  expect(handle).toBeNull();
});
