// A page that is closed, or loaded again, while a large paste still goes in
// hands over all of it.

import { cleanup, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { BIG_PASTE_CHARS } from "./paste-big";
import { PageEditor } from "./PageEditor";

beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

async function open(body: string, pageKey?: string) {
  const onChange = vi.fn<(body: string) => void>();
  let ready = false;
  const onArriving = vi.fn<(arriving: boolean) => void>();
  const page = render(<PageEditor body={body} pageKey={pageKey} onChange={onChange} onArriving={onArriving} onReady={(handle) => (ready = handle !== null)} />);
  await vi.waitFor(() => expect(ready).toBe(true));
  const paste = (data: Record<string, string>) => {
    const editor = page.container.querySelector(".ProseMirror")!;
    editor.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => data[type] ?? "" } }));
    // It is on its way: not all is in the page yet.
    expect(page.container.querySelector(".kasten-saving")!.textContent).toBe("Pasting the rest…");
  };
  return { page, onChange, onArriving, paste };
}
const lines = Array.from({ length: Math.ceil(BIG_PASTE_CHARS / 40) }, (_, i) => `Line ${i} of a text that is long enough to count.`);

describe("a page left while a large paste goes in", () => {
  it("hands over the whole text when it is closed", async () => {
    const { page, onChange, paste } = await open("");
    paste({ "text/plain": lines.join("\n\n") });
    page.unmount();
    expect(onChange).toHaveBeenLastCalledWith(`${lines.join("\n\n")}\n`);
  });

  it("says at once that something is on its way, writes all of it now and then, and says when it is in", async () => {
    // Every wait of the page's own is over at once: the paste is still going in when the page is written.
    const { page, onChange, onArriving, paste } = await open("");
    const wait = globalThis.setTimeout;
    const soon = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms = 0) => wait(fn, ms >= 1000 ? 0 : ms)) as never);
    const table = Array.from({ length: 900 }, (_, r) => `a${r}\tsome words in a cell ${r}`).join("\n");
    paste({ "text/plain": table });
    expect(onArriving.mock.calls).toEqual([[true]]);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 50_000, interval: 1 });
    expect(onArriving).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall![0].match(/^\| a\d+/gm)).toHaveLength(900);
    await vi.waitFor(() => expect(onArriving).toHaveBeenLastCalledWith(false), { timeout: 50_000 });
    expect(page.container.querySelector(".kasten-saving")).toBeNull();
    soon.mockRestore();
  });

  it("ends what it said was on its way when it is closed", async () => {
    const { page, onArriving, paste } = await open("");
    paste({ "text/plain": lines.join("\n\n") });
    page.unmount();
    expect(onArriving.mock.calls).toEqual([[true], [false]]);
  });

  it("has all of it when the page comes back", async () => {
    const { page, onChange, paste } = await open("Before.\n", "a-page");
    paste({ "text/plain": lines.join("\n\n") });
    page.unmount();
    const left = onChange.mock.lastCall![0];
    const again = await open(left, "a-page");
    const shown = again.page.container.querySelector(".ProseMirror")!.textContent;
    expect(lines.filter((line) => !shown.includes(line))).toEqual([]);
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
