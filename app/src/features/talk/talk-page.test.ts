import { beforeEach, describe, expect, it } from "vitest";

import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { EXAMPLE_TITLE, newTalk } from "./new-talk";
import { picturesOf } from "./pictures";
import { setTalkPane, toggleSlides, useTalkPanes } from "./state";

const PATH = "projects/trip/pages/plan.md";
let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  usePrefs.getState().set({ talkSlides: true });
  useTalkPanes.setState({ of: {} });
  vault = new MemoryVault({ "projects/trip/_project.md": "---\ntitle: Trip\nkind: project\n---\n", [PATH]: "---\ntitle: Plan\nproject: trip\n---\nWords.\n" });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(PATH);
});

describe("Write a talk", () => {
  it("makes a page of the project in front with an example to write over, and opens it", async () => {
    await newTalk();
    const path = useWorkspace.getState().place.path!;
    expect(path).not.toBe(PATH);
    const note = await vault.read(path);
    expect(note.meta.title).toBe(EXAMPLE_TITLE);
    expect(note.meta.project).toBe("trip");
    expect(note.text).toContain("\nlayout: talk\n");
    expect(note.text).toContain("## A heading starts a slide");
    // The page it was started from is as it was.
    expect((await vault.read(PATH)).text).not.toContain("layout");
  });
});

describe("Page and slides", () => {
  it("is remembered beside the page, and only opens over a narrow one", () => {
    setTalkPane("a", { narrow: false, over: false });
    toggleSlides("a");
    expect(usePrefs.getState().talkSlides).toBe(false);
    setTalkPane("a", { narrow: true, over: false });
    toggleSlides("a");
    expect(useTalkPanes.getState().of.a).toEqual({ narrow: true, over: true });
    expect(usePrefs.getState().talkSlides).toBe(false);
  });
});

it("finds the pictures a slide shows", () => {
  expect(picturesOf({ shows: ["Words", "![A bird](assets/bird.png)\n![](<assets/a b.png>)"] })).toEqual(["assets/bird.png", "assets/a b.png"]);
});
