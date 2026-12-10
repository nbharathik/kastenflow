import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("../../lib/api", () => ({ inTauri: () => true }));

import { isStudio, useStudios } from "./studios";

describe("which projects are Studios", () => {
  beforeEach(() => {
    invoke.mockReset();
    useStudios.setState({ folders: new Set() });
  });

  it("asks the core and knows a Studio by its folder", async () => {
    invoke.mockResolvedValue([{ folder: "trip", path: "projects/trip/_project.md", title: "Trip" }]);
    await useStudios.getState().load();
    expect(invoke).toHaveBeenCalledWith("studio_list");
    expect(isStudio("trip")).toBe(true);
    expect(isStudio("garden")).toBe(false);
    expect(isStudio(null)).toBe(false);
  });

  it("keeps the same set when nothing changed, so nothing draws again", async () => {
    invoke.mockResolvedValue([{ folder: "trip", path: "p", title: "Trip" }]);
    await useStudios.getState().load();
    const first = useStudios.getState().folders;
    await useStudios.getState().load();
    expect(useStudios.getState().folders).toBe(first);
  });

  it("says nothing is a Studio when the app cannot answer", async () => {
    invoke.mockRejectedValue("no vault");
    await useStudios.getState().load();
    expect(useStudios.getState().folders.size).toBe(0);
  });
});
