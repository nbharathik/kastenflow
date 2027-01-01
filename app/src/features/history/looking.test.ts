// The ways out of an earlier version that the window has for everything: its
// Back arrow, and opening the page again.

import { beforeEach, describe, expect, it } from "vitest";

import { canStepBack, stepBack } from "../workspace/step";
import { useWorkspace } from "../workspace/store";
import { currentTab, initialLayout } from "../workspace/tabs";
import type { Entry } from "./entries";
import { lookAt, useLooking } from "./look-state";

const PAGE = { view: "page", path: "projects/garden.md" } as const;
const ws = () => useWorkspace.getState();
const tab = () => currentTab(ws().layout).id;
const look = () => lookAt(tab(), { path: PAGE.path, entry: {} as Entry, entries: [] });
const looks = () => useLooking.getState().at[tab()] !== undefined;

beforeEach(() => {
  useLooking.setState({ at: {} });
  useWorkspace.setState({ layout: initialLayout({ view: "projects" }) });
});

describe("leaving an earlier version", () => {
  it("is one step back, and the page stays; the next step leads on", () => {
    ws().go(PAGE);
    look();
    stepBack();
    expect(looks()).toBe(false);
    expect(ws().place).toMatchObject(PAGE);
    stepBack();
    expect(ws().place.view).toBe("projects");
  });

  it("is a step also where there is nowhere else to go back to", () => {
    useWorkspace.setState({ layout: initialLayout(PAGE) });
    expect(canStepBack()).toBe(false);
    look();
    expect(canStepBack()).toBe(true);
    stepBack();
    expect(looks()).toBe(false);
  });

  it("comes with opening the page again, as from the sidebar", () => {
    ws().go(PAGE);
    look();
    ws().go(PAGE);
    expect(looks()).toBe(false);
    expect(ws().place).toMatchObject(PAGE);
  });
});
