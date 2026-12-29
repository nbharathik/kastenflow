// Undo after a capture: a new card goes to the trash while nothing was
// written in it, and pictures that came meanwhile do not count as writing.

import { beforeEach, expect, it, vi } from "vitest";

import { undoLast } from "../workspace/undo";
import { useWorkspace } from "../workspace/store";
import { sayKept } from "./kept";

const CARD = { path: "inbox/a.md", title: "A", place: "Inbox" };
let text = "";
const trash = vi.fn(async () => "gone");

beforeEach(() => {
  text = "Words\n\n![Chart](https://a.example/c.png)\n";
  trash.mockClear();
  useWorkspace.setState({ client: { read: async () => ({ text }) } as never, toasts: [], filesChanged: async () => {}, trash: trash as never });
});

it("puts a card in the trash, also once its pictures are kept", async () => {
  await sayKept(CARD);
  text = text.replace("https://a.example/c.png", "../assets/c.png");
  await undoLast();
  expect(trash).toHaveBeenCalledWith("inbox/a.md", false, expect.anything());
});

it("leaves a card that was written in", async () => {
  await sayKept(CARD);
  text += "\nMy own thought\n";
  await undoLast();
  expect(trash).not.toHaveBeenCalled();
});

it("takes a quote back by its commit, and never trashes the page it is in", async () => {
  const undoCommit = vi.fn(async () => ({ reverted: ["c1"], conflict: null }));
  useWorkspace.setState({ client: { undoCommit } as never });
  await sayKept({ path: "library/essay.md", title: "Essay", place: "Essay", quoted: true, commit: "c1" });
  await undoLast();
  expect(undoCommit).toHaveBeenCalledWith("c1");
  expect(trash).not.toHaveBeenCalled();
});
