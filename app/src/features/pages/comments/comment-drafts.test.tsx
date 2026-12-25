// A comment that was not sent yet: kept for its page and section, shown
// wherever the page's comments are, and gone once it is sent.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setFileRoot } from "../../../lib/vault/file-url";
import { pageTextOf } from "../../annotations/anchor";
import type { EditorText } from "../../annotations/doc-text";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { commentDraft, MOST_PAGES, moveCommentDrafts, partsRenamed, sectionPart, setCommentDraft, writeCommentDrafts } from "./comment-drafts";
import { CommentsColumn } from "./CommentsColumn";
import { CommentsTab } from "./CommentsTab";
import { focusAddComment } from "./focus-add";
import type { CommentsEditor } from "./use-comments";

const PATH = "library/plan.md";
const OTHER = "library/other.md";
const SEED = { [PATH]: "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Plan\n---\nWords.\n", [OTHER]: "---\ntitle: Other\n---\nMore.\n" };

const editorWith = (...titles: string[]) => {
  const text = { ...pageTextOf(titles.map((title) => ({ title, text: title }))), pos: [] } as EditorText;
  return { current: { annotationText: () => text, selectedWords: () => null, showWords: () => true, showSection: () => true, caretSection: () => 0 } satisfies CommentsEditor };
};
const one = editorWith("Words.");
const two = editorWith("First", "Second");

let vault: MemoryVault;
const tab = (path = PATH, editor = one) => <CommentsTab client={vault} path={path} editor={editor} ready={1} body="x" />;
const field = (name = "Comment on this page") => screen.findByRole("textbox", { name }) as Promise<HTMLTextAreaElement>;
const write = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
/** What is stored, as the next start of the app finds it: another vault in between lets go of what the window holds. */
function restart() {
  writeCommentDrafts();
  setFileRoot("/vaults/between");
  commentDraft({ id: null, path: "none" }, "");
  setFileRoot("/vaults/a");
}

beforeEach(async () => {
  restart();
  localStorage.clear();
  vault = new MemoryVault({ ...SEED });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  setFileRoot("/vaults/a");
});
afterEach(() => {
  cleanup();
  setFileRoot(null);
});

describe("a comment being written", () => {
  it("is there again after its field was gone, and after a restart, and not on another page", async () => {
    const view = render(tab());
    write(await field(), "Half a thought");
    view.unmount();
    restart();
    const other = render(tab(OTHER));
    expect((await field()).value).toBe("");
    other.unmount();
    render(tab());
    expect((await field()).value).toBe("Half a thought");
  });

  it("is stored as the field is hidden or closed, without waiting", async () => {
    const view = render(tab());
    write(await field(), "Quick");
    view.unmount();
    expect(Object.values({ ...localStorage }).join()).toContain("Quick");
  });

  it("goes once it is sent, and leaves nothing in storage", async () => {
    const view = render(tab());
    write(await field(), "All of it");
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(async () => expect((await field()).value).toBe(""));
    expect((await vault.comments(PATH)).map((c) => c.text)).toEqual(["All of it"]);
    view.unmount();
    expect(Object.keys(localStorage).filter((k) => k.startsWith("kasten.comment-drafts:"))).toEqual([]);
  });

  it("stays when it could not be sent", async () => {
    vi.spyOn(vault, "addComment").mockRejectedValue(new Error("The disk is full"));
    const view = render(tab());
    write(await field(), "Keep me");
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("The disk is full"));
    expect((await field()).value).toBe("Keep me");
    view.unmount();
    restart();
    render(tab());
    expect((await field()).value).toBe("Keep me");
  });

  it("is the same in the column and the tab, each section with its own", async () => {
    render(
      <>
        <CommentsColumn client={vault} path={PATH} editor={two} ready={1} body="x" />
        {tab(PATH, two)}
      </>,
    );
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: "Comment on section 2, Second" })).toHaveLength(2));
    const [column, panel] = screen.getAllByRole("textbox", { name: "Comment on section 2, Second" }) as HTMLTextAreaElement[];
    write(column!, "On the second");
    expect(panel!.value).toBe("On the second");
    for (const box of screen.getAllByRole("textbox", { name: "Comment on section 1, First" }) as HTMLTextAreaElement[]) expect(box.value).toBe("");
  });

  it("stands in the page's own field when its section is gone", async () => {
    const view = render(tab(PATH, two));
    write(await field("Comment on section 2, Second"), "Left over");
    view.unmount();
    render(tab(PATH, editorWith("First", "Third", "Fourth")));
    expect((await field("Comment on the whole page")).value).toBe("Left over");
  });

  it("takes the cursor when it is asked for", async () => {
    render(tab());
    const box = await field();
    act(() => focusAddComment());
    expect(document.activeElement).toBe(box);
    expect(within(box.closest("section")!).getByRole("button", { name: "Comment" })).toBeTruthy();
  });
});

describe("the drafts kept", () => {
  const page = { id: "id-1", path: "library/a.md" };
  const loose = { id: null, path: "library/loose.md" };

  it("belong to their vault, and follow a page by its id or its new path", () => {
    setCommentDraft(page, "", "By id");
    setCommentDraft(loose, "", "By path");
    moveCommentDrafts(new Map([[loose.path, "library/new.md"]]));
    restart();
    expect(commentDraft({ id: "id-1", path: "inbox/moved.md" }, "")).toBe("By id");
    expect(commentDraft({ id: null, path: "library/new.md" }, "")).toBe("By path");
    expect(commentDraft(loose, "")).toBe("");
    // Another page that took its place is not it.
    expect(commentDraft({ id: "id-2", path: page.path }, "")).toBe("");
    setFileRoot("/vaults/b");
    expect(commentDraft(page, "")).toBe("");
  });

  it("go with a section that gets another name", () => {
    const [first, second, renamed] = [sectionPart("First", 1), sectionPart("Second", 1), sectionPart("Later", 1)];
    setCommentDraft(page, second, "Mine");
    partsRenamed(page, ["", first, second], ["", first, renamed]);
    expect(commentDraft(page, renamed)).toBe("Mine");
    expect(commentDraft(page, second)).toBe("");
  });

  it("are the latest hundred pages", () => {
    vi.useFakeTimers();
    for (let i = 0; i < MOST_PAGES + 5; i++) {
      vi.setSystemTime(1_000_000 + i);
      setCommentDraft({ id: null, path: `library/${i}.md` }, "", `Words ${i}`);
    }
    vi.useRealTimers();
    restart();
    expect(commentDraft({ id: null, path: "library/4.md" }, "")).toBe("");
    expect(commentDraft({ id: null, path: "library/5.md" }, "")).toBe("Words 5");
  });
});
