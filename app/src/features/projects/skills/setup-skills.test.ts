// "Set up Skills" from the palette and the Projects view: one call to the client, the lists read again, the
// Skills project opened, and a notice that says what happened (also when it was all there already, or failed).

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SkillsSetup } from "../../../lib/vault/project-types";
import type { VaultClient } from "../../../lib/vault/types";
import { COMMANDS } from "../../workspace/overlays/commands";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { setUpSkills } from "./setup-skills";

const MADE: SkillsSetup = { project: "projects/skills/_project.md", folder: "skills", written: ["projects/skills/_project.md", "tags/skill.yaml", "projects/skills/pages/How I write.md"] };

function fake(setupSkills: () => Promise<SkillsSetup>) {
  const client = { label: "test-vault", kind: "vault", setupSkills: vi.fn(setupSkills), list: vi.fn(async () => []), tagSchemas: vi.fn(async () => []), boards: vi.fn(async () => []), sources: vi.fn(async () => []) };
  useWorkspace.setState({ client: client as unknown as VaultClient, ready: true, notes: [], ...derive(initialLayout()), toasts: [], stack: [], stackOpen: false });
  return client;
}

const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(() => {
  useWorkspace.setState({ client: null, toasts: [] });
});

describe("Set up Skills", () => {
  it("is a palette command found by the words a person would try", () => {
    const command = COMMANDS.find((c) => c.id === "setup-skills")!;
    expect(command.label).toBe("Set up Skills");
    for (const word of ["skill", "style", "memory", "assistant"]) expect(command.words).toContain(word);
    expect(COMMANDS.filter((c) => c.id === "setup-skills")).toHaveLength(1);
  });

  it("asks the client once, opens the Skills project and says what it made", async () => {
    const client = fake(async () => MADE);
    expect(await setUpSkills()).toBe(true);
    expect(client.setupSkills).toHaveBeenCalledTimes(1);
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/skills/_project.md" });
    expect(toasts()).toEqual(["Skills are set up: three pages to edit in the Skills project"]);
  });

  it("says so, and still opens the project, when everything was there already", async () => {
    fake(async () => ({ ...MADE, written: [] }));
    expect(await setUpSkills()).toBe(true);
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/skills/_project.md" });
    expect(toasts()).toEqual(["Skills were already set up"]);
  });

  it("tells the person why when it cannot, and opens nothing", async () => {
    fake(async () => {
      throw new Error("The vault is read-only");
    });
    const before = useWorkspace.getState().place;
    expect(await setUpSkills()).toBe(false);
    expect(toasts()).toEqual(["The vault is read-only"]);
    expect(useWorkspace.getState().place).toEqual(before);
  });

  it("does nothing while no vault is open", async () => {
    expect(await setUpSkills()).toBe(false);
    expect(toasts()).toEqual([]);
  });
});
