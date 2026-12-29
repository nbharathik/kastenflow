import { afterEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../features/workspace/store";
import { refuseStrayDrop } from "./file-drops";

function drag(type: string, types: string[], taken = false): DragEvent {
  const event = new Event(type, { cancelable: true }) as DragEvent;
  Object.defineProperty(event, "dataTransfer", { value: { types, dropEffect: "copy" } });
  if (taken) event.preventDefault();
  return event;
}

describe("stray file drops", () => {
  it("are refused, so the window never opens the file in place of the app", () => {
    const over = drag("dragover", ["Files"]);
    refuseStrayDrop(over);
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer!.dropEffect).toBe("none");
    const drop = drag("drop", ["Files"]);
    refuseStrayDrop(drop);
    expect(drop.defaultPrevented).toBe(true);
  });

  it("leave drops something took, and drags without files, alone", () => {
    const taken = drag("dragover", ["Files"], true);
    refuseStrayDrop(taken);
    expect(taken.dataTransfer!.dropEffect).toBe("copy");
    const text = drag("drop", ["text/plain"]);
    refuseStrayDrop(text);
    expect(text.defaultPrevented).toBe(false);
  });

  it("take Markdown and folders to import, and PDFs to read, but no other files", () => {
    const over = (type: string) => {
      const event = new Event("dragover", { cancelable: true }) as DragEvent;
      Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], items: [{ kind: "file", type }], dropEffect: "copy" } });
      refuseStrayDrop(event);
      return event.dataTransfer!.dropEffect;
    };
    expect(over("")).toBe("copy");
    expect(over("text/markdown")).toBe("copy");
    expect(over("application/pdf")).toBe("copy");
    expect(over("image/png")).toBe("none");
  });

  const dropped = (own: boolean, ...names: string[]) => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    const event = new Event("drop", { cancelable: true }) as DragEvent;
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files: names.map((name) => new File(["x"], name)), items: [] } });
    refuseStrayDrop(event, own);
    expect(event.defaultPrevented).toBe(true);
    return toast.mock.calls.map((call) => call[0] as string);
  };
  const { toast } = useWorkspace.getState();
  afterEach(() => useWorkspace.setState({ toast }));

  it("say so when nothing keeps the file, and where it can be kept", () => {
    expect(dropped(false, "words.txt")).toEqual(["“words.txt” was not kept. Drop it on a page or a whiteboard to keep it there"]);
    expect(dropped(false, "a.txt", "b.png")).toEqual(["2 files were not kept. Drop them on a page or a whiteboard to keep them there"]);
  });

  it("leave a page's own window on its page", () => {
    for (const name of ["Trip.md", "paper.pdf"]) expect(dropped(true, name)).toEqual(["Drop this on the main window to bring it in"]);
  });
});
