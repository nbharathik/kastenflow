// What the box asks the vault for as words are typed: at once for each key,
// and an answer that comes late never takes the place of a newer one.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FindRequest, FoundNotes } from "../../../../../lib/vault/search-types";
import { MemoryVault } from "../../../preview/memory-vault";
import { useWorkspace } from "../../../store";
import { derive } from "../../../store-layout";
import { initialLayout } from "../../../tabs";
import { usePaletteInput } from "./use-input";

const answers = new Map<string, { give(title: string, meant?: string): Promise<void>; fail(): Promise<void> }>();
const find = vi.fn(
  ({ query }: FindRequest) =>
    new Promise<FoundNotes>((resolve, reject) => {
      answers.set(query, {
        give: (title, meant) =>
          act(async () => resolve({ hits: [{ path: `library/${title}.md`, title, icon: null, kind: "page", project: null, snippet: "s", titleMarks: [], snippetMarks: [], heading: null, near: false }], meant: meant ?? null, more: false })),
        fail: () => act(async () => reject(new Error("no index"))),
      });
    }),
);

beforeEach(async () => {
  localStorage.clear();
  answers.clear();
  find.mockClear();
  const vault = new MemoryVault({ "library/kiln.md": "---\ntitle: Kiln firing\n---\nStoneware.\n" });
  vault.findNotes = find;
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: ["library/kiln.md"], toasts: [] });
});
afterEach(cleanup);

const open = (query: string) => {
  const hook = renderHook(({ q }) => usePaletteInput(q, { picked: null }), { initialProps: { q: query } });
  return { type: (q: string) => hook.rerender({ q }), pending: () => hook.result.current.pending, meant: () => hook.result.current.meant, text: () => hook.result.current.groups.find((g) => g.id === "text")?.rows.map((r) => r.label) };
};

it("asks at once for each key, with the pages opened lately", () => {
  const box = open("");
  box.type("ab");
  box.type("abc");
  expect(find.mock.calls.map(([r]) => [r.query, r.recent])).toEqual([["ab", ["library/kiln.md"]], ["abc", ["library/kiln.md"]]]);
  box.type("> abc");
  expect(find).toHaveBeenCalledTimes(2);
  expect(box.pending()).toBe(false);
});

it("keeps the last answer until a newer one is there, and drops one older than it", async () => {
  const box = open("ab");
  await answers.get("ab")!.give("one");
  box.type("abc");
  box.type("abcd");
  expect([box.text(), box.pending()]).toEqual([["one"], true]);
  await answers.get("abcd")!.give("three", "abide");
  expect([box.text(), box.pending(), box.meant()]).toEqual([["Did you mean “abide”?", "three"], false, "abide"]);
  await answers.get("abc")!.give("two");
  expect(box.text()).toEqual(["Did you mean “abide”?", "three"]);
});

it("shows nothing of an earlier answer when the newer search fails, or the box is emptied", async () => {
  const box = open("ab");
  await answers.get("ab")!.give("one");
  box.type("abc");
  await answers.get("abc")!.fail();
  expect([box.text(), box.pending()]).toEqual([undefined, false]);
  box.type("ab");
  box.type("");
  await answers.get("ab")!.give("one");
  await waitFor(() => expect(box.text()).toBeUndefined());
});
