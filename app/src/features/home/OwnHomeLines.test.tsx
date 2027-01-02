// What Home says besides its parts, on a page of one's own: each only while it
// has something to say, and where no part on the page says it.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { showOnHome } from "./home-pins";
import { OwnHomeFoot, OwnHomeTop } from "./OwnHomeLines";

/** A page's text, as its editor holds it. */
function body(text: string): BodyStore {
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    subscribe: (run) => (listeners.add(run), () => void listeners.delete(run)),
    set: (next) => {
      text = next;
      for (const run of listeners) run();
    },
  };
}

beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
  await useWorkspace.getState().connect({ client: new MemoryVault({ "library/a.md": "---\ntitle: Alpha\n---\nA\n" }) });
});
afterEach(cleanup);

it("has what is pinned to Home at its end, until the page has the part that shows it", async () => {
  showOnHome("library/a.md", true);
  const text = body("Some words.\n");
  render(<OwnHomeFoot body={text} />);
  expect(await screen.findByRole("region", { name: "Pinned" })).toBeTruthy();
  act(() => text.set("![[#view:Pinned]]\n"));
  expect(screen.queryByRole("region", { name: "Pinned" })).toBeNull();
});

it("takes no room under the title while there is nothing to say", async () => {
  const { container } = render(<OwnHomeTop />);
  await act(async () => {});
  expect(container.querySelector(".kasten-home-top")!.childElementCount).toBe(0);
});
