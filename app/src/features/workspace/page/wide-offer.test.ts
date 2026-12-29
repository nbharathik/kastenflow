// The wide page is offered once, on a page of the usual width only.

import { beforeEach, expect, it, vi } from "vitest";

import { useWorkspace } from "../store";
import { keepLayout, usePageLayouts } from "./page-layout";
import type { PageSession } from "./page-session";
import { offerWidePage } from "./wide-offer";

const session = () => ({ editHeader: vi.fn(), flush: vi.fn(() => Promise.resolve()) }) as unknown as PageSession;
const notices = () => useWorkspace.getState().toasts.filter((t) => t.text === "Columns have more room on a wide page");

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ toasts: [] });
});

it("comes once, and its button makes the page wide", () => {
  const page = session();
  offerWidePage(page);
  offerWidePage(page);
  expect(notices()).toHaveLength(1);
  notices()[0]!.action!.run();
  expect(page.editHeader).toHaveBeenCalledWith("width", "wide");
  expect(usePageLayouts.getState().of.get(page)?.width).toBe("wide");
});

it("does not come on a page that is wide already, and is still there for the next one", () => {
  const page = session();
  keepLayout(page, { width: "wide" });
  offerWidePage(page);
  expect(notices()).toHaveLength(0);
  offerWidePage(session());
  expect(notices()).toHaveLength(1);
});
