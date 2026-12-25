// The sidebar goes and comes back (Ctrl+\, focus mode): the keys are where they were before.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SidebarDock } from "./SidebarDock";

beforeEach(() => void vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as never));
afterEach(cleanup);

const view = (open: boolean, panel = true) => (
  <>
    <SidebarDock open={open} edge={false} />
    <section className="kasten-pane is-focused">
      <div data-scroll-root="">
        <div className="kasten-page-main" />
      </div>
      {panel && <button type="button">Details</button>}
    </section>
  </>
);
const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "\\" }));
const inSidebar = () => document.activeElement?.closest('nav[aria-label="Sidebar"]') !== null;

it("gives them back to the sidebar they were in", async () => {
  const { rerender, container } = render(view(true));
  act(() => container.querySelector<HTMLElement>("nav button")!.focus());
  press();
  rerender(view(false));
  expect(document.activeElement).toBe(container.querySelector(".kasten-page-main"));
  rerender(view(true));
  expect(inSidebar()).toBe(true);
});

it("leaves them in the page when they were on something else that went", async () => {
  const { rerender, container } = render(view(true));
  act(() => container.querySelector<HTMLElement>("section button")!.focus());
  press();
  rerender(view(false, false));
  expect(document.activeElement).toBe(container.querySelector(".kasten-page-main"));
  rerender(view(true));
  expect(document.activeElement).toBe(container.querySelector(".kasten-page-main"));
});
