// A page that is closed, or loaded again, while a large paste still goes in
// hands over all of it.

import { cleanup, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { BIG_PASTE_CHARS } from "./paste-big";
import { PageEditor } from "./PageEditor";

beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

async function open(body: string) {
  const onChange = vi.fn<(body: string) => void>();
  let ready = false;
  const page = render(<PageEditor body={body} onChange={onChange} onReady={(handle) => (ready = handle !== null)} />);
  await vi.waitFor(() => expect(ready).toBe(true));
  const paste = (data: Record<string, string>) => {
    const editor = page.container.querySelector(".ProseMirror")!;
    editor.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => data[type] ?? "" } }));
    // It is on its way: not all is in the page yet.
    expect(page.container.querySelector(".kasten-saving")!.textContent).toBe("Pasting the rest…");
  };
  return { page, onChange, paste };
}
const lines = Array.from({ length: Math.ceil(BIG_PASTE_CHARS / 40) }, (_, i) => `Line ${i} of a text that is long enough to count.`);

describe("a page left while a large paste goes in", () => {
  it("hands over the whole text when it is closed", async () => {
    const { page, onChange, paste } = await open("");
    paste({ "text/plain": lines.join("\n\n") });
    page.unmount();
    expect(onChange).toHaveBeenLastCalledWith(`${lines.join("\n\n")}\n`);
  });

  it("hands over all of a formatted text when the page is loaded again", async () => {
    const { page, onChange, paste } = await open("");
    paste({ "text/html": `<ul>${lines.map((line) => `<li>${line}</li>`).join("")}</ul><p>End</p>`, "text/plain": "x" });
    page.rerender(<PageEditor body={"Changed elsewhere.\n"} onChange={onChange} />);
    const saved = onChange.mock.lastCall![0];
    expect(saved.match(/Line \d+ of/g)).toHaveLength(lines.length);
    expect(saved.endsWith("End\n")).toBe(true);
  });
});
