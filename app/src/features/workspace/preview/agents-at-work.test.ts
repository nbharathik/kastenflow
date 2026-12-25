// The preview's agents at work: three on the example vault, what they changed,
// and what a person may do about each.

import { describe, expect, it } from "vitest";

import { sampleWork, standInsFor } from "./agents-at-work";
import { MemoryVault } from "./memory-vault";
import { loadDevSamples, loadSamples } from "./samples";

const NOW = Date.UTC(2026, 8, 24, 12, 0, 0);
const SINCE = NOW - 24 * 3_600_000;
const ROADMAP = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const DRAFT = "projects/note-taking-study/pages/report-draft.md";

async function dev() {
  const samples = await loadDevSamples();
  const vault = new MemoryVault(samples, undefined, () => NOW);
  vault.atWork = standInsFor(samples);
  vault.addVersions(sampleWork(samples, NOW));
  const agent = async (client: string) => (await vault.agentsNow(SINCE)).agents.find((a) => a.client === client)!;
  return { vault, agent };
}

describe("the preview's agents at work", () => {
  it("says who does what, with sessions that exist", async () => {
    const { vault } = await dev();
    const { agents } = await vault.agentsNow(SINCE);
    expect(agents.map((a) => [a.client, a.state])).toEqual([["claude-code", "working"], ["codex", "working"], ["chat", "connected"]]);
    expect(agents[0]).toMatchObject({ doing: { words: "Changing “Photo organiser roadmap”", path: ROADMAP }, changes: 2, mode: "balanced", access: "on", project: "photo-organiser" });
    expect(agents[0]!.pages).toEqual([DRAFT, ROADMAP]);
    const ids = (await vault.sessions()).map((s) => s.id);
    for (const a of agents) if (a.session) expect(ids).toContain(a.session);
    expect((await vault.agentsNow(SINCE)).together).toEqual([{ path: DRAFT, clients: ["claude-code", "codex"] }]);
  });

  it("answers on the vault a new preview starts with too", async () => {
    const samples = await loadSamples();
    const vault = new MemoryVault(samples, undefined, () => NOW);
    vault.atWork = standInsFor(samples);
    const { agents } = await vault.agentsNow(SINCE);
    expect(agents).toHaveLength(3);
    expect(agents.every((a) => a.session === null && a.changes === 0)).toBe(true);
    expect(agents[0]!.doing!.words).toMatch(/^Changing “.+”$/);
  });

  it("takes what the person sets for an agent", async () => {
    const { vault, agent } = await dev();
    await vault.setAgentAccess("claude-code", "off");
    expect(await agent("claude-code")).toMatchObject({ access: "off", state: "idle", doing: null });
    await vault.setAgentAccess("claude-code", "on");
    await vault.setAgentOwnMode("claude-code", "review");
    expect(await agent("claude-code")).toMatchObject({ access: "on", state: "working", mode: "review", ownMode: "review" });
    await vault.trustSession("preview-codex", 60);
    expect((await agent("codex")).trustedUntil).toBe(NOW + 3_600_000);
    await vault.untrustSession("preview-codex");
    expect((await agent("codex")).trustedUntil).toBeNull();
  });

  it("keeps one that is off in the list when it is gone, so it can be let in again", async () => {
    const { vault, agent } = await dev();
    vault.atWork = [];
    await vault.setAgentAccess("somebody", "off");
    expect(await agent("somebody")).toMatchObject({ via: "history", state: "idle", access: "off", session: null });
  });

  it("undoes one page of a session and leaves the other", async () => {
    const { vault, agent } = await dev();
    const draft = (await vault.read(DRAFT)).text;
    const undone = await vault.undoSessionPage("preview-claude-code", ROADMAP);
    expect(undone).toMatchObject({ conflict: null, together: 0 });
    expect(undone.reverted).toHaveLength(1);
    expect((await vault.read(ROADMAP)).text).not.toContain("fn score");
    expect((await vault.read(DRAFT)).text).toBe(draft);
    expect((await agent("claude-code")).undone).toBe(false);
  });
});
