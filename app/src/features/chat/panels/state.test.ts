// Which AI panels are open beside the pages: one for each page, a few at once, and a plain word at the limit.

import { beforeEach, describe, expect, it } from "vitest";

import { useWorkspace } from "../../workspace/store";
import { closeAiPanel, DEFAULT_PANELS, LIMIT_KEY, openAiPanel, panelKey, panelLimit, usePanels } from "./state";

const PLAN = { path: "library/plan.md", id: "id-plan" };
const NOTES = { path: "library/notes.md", id: "id-notes" };
const IDEAS = { path: "library/ideas.md" };
const LOGS = { path: "library/logs.md", id: "id-logs" };

const keys = () => usePanels.getState().list.map((p) => p.key);

beforeEach(() => {
  localStorage.clear();
  usePanels.setState({ list: [] });
  useWorkspace.setState({ toasts: [] });
});

describe("opening a panel", () => {
  it("opens one for the page, named by the page's id (a rename does not make a second)", () => {
    expect(openAiPanel(PLAN)).toBe("opened");
    expect(keys()).toEqual(["id-plan"]);
    expect(panelKey(PLAN)).toBe("id-plan");
    expect(panelKey(IDEAS)).toBe("library/ideas.md");
    // The same page after a rename still names the same panel.
    expect(openAiPanel({ path: "library/plan-v2.md", id: "id-plan" })).toBe("shown");
    expect(keys()).toEqual(["id-plan"]);
  });

  it("opens the panel of a page that has one again by showing it, expanded", () => {
    openAiPanel(PLAN);
    usePanels.getState().toggle("id-plan");
    expect(usePanels.getState().list[0]!.collapsed).toBe(true);
    expect(openAiPanel(PLAN)).toBe("shown");
    expect(usePanels.getState().list[0]!.collapsed).toBe(false);
  });

  it("counts the times an open panel is shown again, so it can take the focus", () => {
    openAiPanel(PLAN);
    expect(usePanels.getState().list[0]!.again).toBe(0);
    openAiPanel(PLAN);
    openAiPanel(PLAN);
    expect(usePanels.getState().list[0]!.again).toBe(2);
  });

  it("keeps several open at once, the newest last", () => {
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    expect(keys()).toEqual(["id-plan", "id-notes"]);
  });

  it("carries the block it was asked about, and counts each new ask", () => {
    openAiPanel(PLAN);
    const first = usePanels.getState().list[0]!;
    expect(first.block).toBeUndefined();
    openAiPanel(PLAN, { text: "A block of words", heading: "Plan" });
    const second = usePanels.getState().list[0]!;
    expect(second.block).toEqual({ text: "A block of words", heading: "Plan" });
    expect(second.ask).toBe(first.ask + 1);
  });
});

describe("the most panels at once", () => {
  it("is three by default, and says so plainly at the limit without opening a fourth", () => {
    expect(panelLimit()).toBe(DEFAULT_PANELS);
    expect(DEFAULT_PANELS).toBe(3);
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    openAiPanel(IDEAS);
    expect(openAiPanel(LOGS)).toBe("full");
    expect(keys()).toHaveLength(3);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["3 AI panels are open, the most at once. Close one to open another."]);
  });

  it("still shows a panel that is open when the limit is reached", () => {
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    openAiPanel(IDEAS);
    expect(openAiPanel(NOTES)).toBe("shown");
    expect(useWorkspace.getState().toasts).toHaveLength(0);
  });

  it("makes room once one is closed", () => {
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    openAiPanel(IDEAS);
    closeAiPanel("id-plan");
    expect(openAiPanel(LOGS)).toBe("opened");
    expect(keys()).toEqual(["id-notes", "library/ideas.md", "id-logs"]);
  });

  it("can be set by the person, between one and six; anything else keeps three", () => {
    localStorage.setItem(LIMIT_KEY, "2");
    expect(panelLimit()).toBe(2);
    localStorage.setItem(LIMIT_KEY, "9");
    expect(panelLimit()).toBe(DEFAULT_PANELS);
    localStorage.setItem(LIMIT_KEY, "0");
    expect(panelLimit()).toBe(DEFAULT_PANELS);
    localStorage.setItem(LIMIT_KEY, "two");
    expect(panelLimit()).toBe(DEFAULT_PANELS);
    localStorage.setItem(LIMIT_KEY, "2");
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    expect(openAiPanel(IDEAS)).toBe("full");
    expect(useWorkspace.getState().toasts[0]!.text).toMatch(/^2 AI panels are open/);
  });
});

describe("closing a panel", () => {
  it("takes it out, and only it", () => {
    openAiPanel(PLAN);
    openAiPanel(NOTES);
    closeAiPanel("id-plan");
    expect(keys()).toEqual(["id-notes"]);
    closeAiPanel("nothing");
    expect(keys()).toEqual(["id-notes"]);
  });
});
