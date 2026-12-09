// The palette's way to open the panel of the page in front, and the app's one way to name it.

import { beforeEach, describe, expect, it } from "vitest";

import { COMMANDS } from "../../workspace/overlays/commands";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { usePanels } from "./state";

const NOTES = [{ path: "library/plan.md", id: "n-plan", title: "Plan", kind: "page" }] as never[];
const command = () => COMMANDS.find((c) => c.id === "ai-panel")!;

beforeEach(() => {
  usePanels.setState({ list: [] });
  useWorkspace.setState({ ...derive(initialLayout({ view: "page", path: "library/plan.md" })), notes: NOTES, toasts: [] });
});

describe("the palette command", () => {
  it("is called Open an AI panel for this page", () => {
    expect(command().label).toBe("Open an AI panel for this page");
    expect(command().words).toContain("assistant");
  });

  it("opens the panel of the page in front, and shows it again when it is open", () => {
    command().run();
    expect(usePanels.getState().list.map((p) => p.key)).toEqual(["n-plan"]);
    usePanels.getState().toggle("n-plan");
    command().run();
    expect(usePanels.getState().list).toHaveLength(1);
    expect(usePanels.getState().list[0]!.collapsed).toBe(false);
  });

  it("does nothing where no page is in front", () => {
    useWorkspace.setState({ ...derive(initialLayout({ view: "trash" })), notes: NOTES });
    command().run();
    expect(usePanels.getState().list).toEqual([]);
  });
});
