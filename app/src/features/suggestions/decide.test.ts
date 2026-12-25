// Deciding a change writes the page through the vault, never over what the
// person wrote, and always with a way back.

import { beforeEach, expect, it, vi } from "vitest";

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { useReview } from "../review/store";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { keep, leaveOut, leaveOutApart } from "./decide";
import { fitted } from "./fit";
import { addWaiting, latest, useSuggestionStore } from "./store";

const PATH = "library/plan.md";
const BODY = "First.\n\nSecond.\n\nThird.\n";
const WANTED = "First, better.\n\nSecond, better.\n\nThird.\n";
const TEXT = `---\nid: 01K5Y2WE1C0MESUGGEST00001\ntitle: Plan\nunknown:   kept\n---\n${BODY}`;

let vault: MemoryVault;
let id: string;
const body = async () => splitFrontmatter((await vault.read(PATH)).text).body;
const picked = async (n: number) => {
  const { all } = fitted(latest(id)!, await body());
  return { change: all.changes[n]!, was: all };
};
const notice = () => useWorkspace.getState().toasts.at(-1)!;

beforeEach(async () => {
  vault = new MemoryVault({ [PATH]: TEXT });
  await useWorkspace.getState().connect({ client: vault });
  useSuggestionStore.setState({ waiting: [], decided: {}, hidden: new Set(), reveal: null });
  await vault.propose(PATH, { after: WANTED, client: "claude-code" });
  await useReview.getState().refresh();
  id = useReview.getState().proposals[0]!.id;
});

it("keeps one change, and the other waits against the page as it then is", async () => {
  expect(await keep(id, await picked(0))).toBe(true);
  // All of the file but the day it was changed.
  expect((await vault.read(PATH)).text.replace(/^updated: .*\n/m, "")).toBe(TEXT.replace("First.", "First, better."));
  expect(latest(id)).toMatchObject({ before: BODY.replace("First.", "First, better."), after: WANTED });
});

it("takes decisions made in quick succession one after another", async () => {
  const [one, two] = [await picked(0), await picked(1)];
  const both = [keep(id, one), leaveOut(id, two, BODY)];
  expect(await Promise.all(both)).toEqual([true, true]);
  expect(await body()).toBe(BODY.replace("First.", "First, better."));
  expect(latest(id)).toBeNull();
  expect(useSuggestionStore.getState().decided).toEqual({});
});

it("shows a change left out as gone at once, and brings it back when that fails", async () => {
  vi.spyOn(vault, "settleProposalPart").mockRejectedValueOnce(new Error("disk full"));
  const going = leaveOut(id, await picked(0), BODY);
  expect(latest(id)!.after).toBe(BODY.replace("Second.", "Second, better."));
  expect(await going).toBe(false);
  expect(latest(id)!.after).toBe(WANTED);
  expect(notice().text).toContain("disk full");
  expect(await body()).toBe(BODY);
});

it("never writes over words the person changed meanwhile", async () => {
  const one = await picked(0);
  const note = await vault.read(PATH);
  await vault.saveBody(PATH, BODY.replace("First.", "Mine."), note.hash);
  expect(await keep(id, one)).toBe(false);
  expect(await body()).toBe(BODY.replace("First.", "Mine."));
  expect(latest(id)!.after).toBe(WANTED);
});

it("lets go of only what no longer fits", async () => {
  const note = await vault.read(PATH);
  await vault.saveBody(PATH, BODY.replace("First.", "Mine."), note.hash);
  expect(await leaveOutApart(id)).toBe(true);
  expect(await body()).toBe(BODY.replace("First.", "Mine."));
  expect(latest(id)!.after).toBe(BODY.replace("First.", "Mine.").replace("Second.", "Second, better."));
});

it("puts a change that was held back in the place of the person's words only when they keep it, and gives them back", async () => {
  addWaiting(PATH, { client: "outside", base: BODY, theirs: BODY.replace("Third.", "Theirs.") });
  id = useSuggestionStore.getState().waiting[0]!.id;
  expect(await body()).toBe(BODY);
  expect(await keep(id, await picked(0))).toBe(true);
  expect(await body()).toBe(BODY.replace("Third.", "Theirs."));
  expect(latest(id)).toBeNull();
  await notice().action!.run();
  expect(await body()).toBe(BODY);
  expect(latest(id)).not.toBeNull();
});
