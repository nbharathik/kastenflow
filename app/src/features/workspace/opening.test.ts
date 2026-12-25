import { beforeEach, expect, it, vi } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { opening, pageShown, withoutFatal } from "./opening";
import { useWorkspace } from "./store";
import { currentTab, initialLayout, navigate } from "./tabs";
import { kept } from "./vault-window";

const at = (path: string) => ({ layout: navigate(initialLayout(), { view: "page", path }), stack: ["side.md", path], stackOpen: true });

beforeEach(async () => {
  localStorage.clear();
  await useWorkspace.getState().connect({ client: new MemoryVault({ "library/a.md": "A\n" }) });
});

it("notes what is drawn at the start until it stands there", async () => {
  opening({ ...at("a.md"), stack: [] });
  expect(kept()?.opening).toEqual(["a.md"]);
  pageShown("other.md");
  pageShown("a.md");
  await vi.waitFor(() => expect(kept()?.opening).toEqual([]));
});

it("forgets the note when the window is closed in between", () => {
  opening(at("a.md"));
  window.dispatchEvent(new Event("pagehide"));
  expect(kept()?.opening).toEqual([]);
});

it("starts without what the window went down with", () => {
  const { layout, stack, left } = withoutFatal({ opening: ["a.md"] }, at("a.md"));
  expect(currentTab(layout).place.view).toBe("home");
  expect(stack).toEqual(["side.md"]);
  expect(left).toEqual(["a.md"]);
  expect(withoutFatal({}, at("a.md"))).toEqual({ ...at("a.md"), layout: expect.anything(), left: [] });
});
