// Where a project's overview opens: a plain click in full, a click with keys
// its own way, and never as the project says for the pages in it.

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { usePeek } from "../../peek/store";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { openOverview, overviewPlace } from "./open";

const PROJECT = "projects/trip/_project.md";

describe("openOverview", () => {
  beforeEach(async () => {
    localStorage.clear();
    usePeek.getState().close();
    usePrefs.getState().set({ newTabs: false });
    await useWorkspace.getState().connect({ client: new MemoryVault({ [PROJECT]: "---\nid: 01J0000000000000000000TRIP\ntitle: Trip\ntype: project\nopens: peek-side\n---\n" }) });
    useWorkspace.getState().go({ view: "home" }, "full");
  });

  it("opens in full in a project whose pages open in a peek", () => {
    openOverview({ path: PROJECT });
    expect(usePeek.getState().peek).toBeNull();
    expect(useWorkspace.getState().place).toEqual(overviewPlace(PROJECT));
  });

  it("opens to the right when asked", () => {
    const panes = () => useWorkspace.getState().layout.panes.length;
    const before = panes();
    openOverview({ path: PROJECT }, "full");
    expect(panes()).toBe(before);
    useWorkspace.getState().go({ view: "home" }, "full");
    openOverview({ path: PROJECT }, "right");
    expect(panes()).toBe(before + 1);
  });
});
