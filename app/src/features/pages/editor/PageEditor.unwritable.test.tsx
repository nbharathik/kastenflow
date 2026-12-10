// A page the editor cannot turn into Markdown does not throw out of the editor and does not look saved:
// the page is told (with the words as plain text, for a crash copy), and nothing is handed on to write.

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageEditor } from "./PageEditor";

const fail = vi.hoisted(() => ({ on: false }));

vi.mock("./session", async (original) => {
  const real = await original<typeof import("./session")>();
  return {
    ...real,
    openNote: (...args: Parameters<typeof real.openNote>) => {
      const note = real.openNote(...args);
      return {
        ...note,
        save: () => {
          if (fail.on) throw new RangeError("Invalid count value: -1");
          return note.save();
        },
      };
    },
  };
});

afterEach(() => {
  cleanup();
  fail.on = false;
});

async function mount(onChange: (body: string) => void, onSaveFailed?: (words: string, message: string) => void) {
  let ready = false;
  const view = render(<PageEditor body={"First line\n"} onChange={onChange} {...(onSaveFailed ? { onSaveFailed } : {})} onReady={(handle) => (ready = handle !== null)} />);
  await vi.waitFor(() => expect(ready).toBe(true));
  return view;
}

/** Types into the page the way the browser does: the text in the paragraph changes and the editor reads it. */
async function type(container: HTMLElement, text: string) {
  const paragraph = container.querySelector(".ProseMirror p")!;
  const node = paragraph.firstChild as Text;
  node.data = text;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe("a change the editor cannot turn into Markdown", () => {
  it("is reported with the words typed, and nothing is written", async () => {
    const onChange = vi.fn();
    const onSaveFailed = vi.fn();
    const { container } = await mount(onChange, onSaveFailed);
    fail.on = true;
    await type(container, "First line, and more");
    await vi.waitFor(() => expect(onSaveFailed).toHaveBeenCalled());
    expect(onSaveFailed).toHaveBeenLastCalledWith("First line, and more", expect.stringContaining("could not"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("is tried again with the next change, and written once it can be", async () => {
    const onChange = vi.fn();
    const onSaveFailed = vi.fn();
    const { container } = await mount(onChange, onSaveFailed);
    fail.on = true;
    await type(container, "First line, and more");
    await vi.waitFor(() => expect(onSaveFailed).toHaveBeenCalled());
    fail.on = false;
    await type(container, "First line, and more again");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("First line, and more again\n"));
  });
});
