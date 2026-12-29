// "Go on with" as the lists of a vault come in one after the other.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import { useBoards } from "../../boards/store";
import { useDecks } from "../../slides/store";
import { useWorkspace } from "../../workspace/store";
import { forgetWorked, workedOn } from "../../workspace/worked";
import { GoOn } from "./GoOn";

const note = (path: string, title: string) => ({ path, title, kind: "page", icon: null, excerpt: "Words.", modified: 1, props: {}, tags: [], project: null, parent: null, id: null }) as unknown as NoteMeta;

beforeEach(() => {
  localStorage.clear();
  forgetWorked();
  useBoards.setState({ list: [], loaded: false });
  useDecks.setState({ list: [], loaded: false, failed: null });
  useWorkspace.setState({ client: { label: "v", read: async () => ({ text: "Words.\n\nNext: ask Dana\n" }) } as never, notes: [note("library/a.md", "Paper")], ready: true, recent: [] });
});
afterEach(cleanup);

describe("“Go on with”", () => {
  it("comes once every list is read, whichever is read first, and says what comes next", async () => {
    workedOn("library/a.md", "wrote");
    const view = render(<GoOn />);
    expect(view.container.textContent).toBe("");
    act(() => useBoards.setState({ loaded: true }));
    expect(view.container.textContent).toBe("");
    act(() => useDecks.setState({ loaded: true }));
    const card = within(screen.getByRole("region", { name: "Go on with" })).getByRole("button", { name: /^Paper, / });
    expect(card).toBeTruthy();
    expect(await within(card).findByText("ask Dana")).toBeTruthy();
  });

  it("shows the cards of the last time in its first frame, until the lists are read", () => {
    workedOn("library/a.md", "wrote");
    useBoards.setState({ loaded: true });
    useDecks.setState({ loaded: true });
    render(<GoOn />).unmount();
    useBoards.setState({ loaded: false });
    render(<GoOn />);
    expect(screen.getByRole("button", { name: /^Paper, / })).toBeTruthy();
  });
});
