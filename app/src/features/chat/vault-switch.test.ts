// A vault's chats and AI panels do not follow the person into another vault: a page of the same path there is another page.

import { beforeEach, describe, expect, it } from "vitest";

import { forgetChats } from "./other-vault";
import { forgetPageThreads, freshThreadOfPage, threadOfPage } from "./panels/page-thread";
import { openAiPanel, usePanels } from "./panels/state";
import { useChat } from "./store";
import { CLAUDE, resetChat, scriptedChat } from "./test-kit";

const PAGE = { key: "library/plan.md", path: "library/plan.md" };

beforeEach(() => {
  localStorage.clear();
  forgetPageThreads();
  usePanels.setState({ list: [] });
  resetChat(scriptedChat([CLAUDE]));
});

describe("switching vault", () => {
  it("closes every AI panel", () => {
    openAiPanel({ path: "library/plan.md" });
    openAiPanel({ path: "library/notes.md" });
    expect(usePanels.getState().list).toHaveLength(2);
    usePanels.getState().clear();
    expect(usePanels.getState().list).toEqual([]);
  });

  it("forgets the threads, so a page of the same path in the next vault starts its own", async () => {
    const first = freshThreadOfPage(PAGE);
    const other = useChat.getState().start();
    expect(Object.keys(useChat.getState().threads)).toEqual(expect.arrayContaining([first, other]));

    // The way the window says it: it does not load the chat for this.
    forgetChats();
    const s = useChat.getState();
    expect(s.threads).toEqual({});
    expect(s.order).toEqual([]);
    expect(s.active).toBeNull();

    const next = await threadOfPage(PAGE);
    expect(next).not.toBe(first);
  });
});
