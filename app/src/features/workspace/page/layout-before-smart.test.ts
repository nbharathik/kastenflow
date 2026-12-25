// A page made smart and taken back is drawn as it was: `layout` has one value, so its sections or its talk would be lost.

import { beforeEach, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ editHeader: vi.fn(), flush: vi.fn(async () => {}) }));
vi.mock("./open-page", () => ({ pageFor: () => session, flushPath: async () => {} }));

import type { NoteMeta } from "../../../lib/vault/types";
import { toggleSmartPage } from "../../pages/present/actions";
import { usePageLayouts } from "./page-layout";

const note = { id: "01A", path: "library/a.md", title: "A" } as NoteMeta;
beforeEach(() => session.editHeader.mockClear());

it.each(["sections", "talk", undefined] as const)("goes back to %s", (layout) => {
  usePageLayouts.setState({ of: new Map([[session as never, layout ? { layout } : {}]]) });
  toggleSmartPage(note);
  expect(session.editHeader).toHaveBeenLastCalledWith("layout", "smart");
  toggleSmartPage(note);
  expect(session.editHeader).toHaveBeenLastCalledWith("layout", layout ?? null);
});
