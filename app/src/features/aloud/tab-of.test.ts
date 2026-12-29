import { afterEach, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { onTabClosed, tabOf } from "./tab-of";

const before = useWorkspace.getState().layout;
afterEach(() => {
  useWorkspace.setState({ layout: before });
  document.body.innerHTML = "";
});

it("tells once that the tab a page is read in was closed, and nothing of the others", () => {
  const tab = (id: string) => ({ id, place: { view: "page" as const, path: `${id}.md` }, back: [], forward: [], pinned: false });
  const layout = (...ids: string[]) => ({ focus: "p", closed: [], panes: [{ id: "p", active: ids[0]!, tabs: ids.map(tab) }] });
  useWorkspace.setState({ layout: layout("a", "b", "c") });
  document.body.innerHTML = '<div class="kasten-pane" data-pane-id="p"><p></p></div><i></i>';
  expect(tabOf(document.querySelector("i")!)).toBeNull();
  const closed = vi.fn();
  onTabClosed(tabOf(document.querySelector("p")!), closed);
  // Another tab in front, and one closed, leave it.
  useWorkspace.setState({ layout: layout("b", "a") });
  expect(closed).not.toHaveBeenCalled();
  useWorkspace.setState({ layout: layout("b") });
  useWorkspace.setState({ layout: layout("b", "c") });
  expect(closed).toHaveBeenCalledOnce();
});
