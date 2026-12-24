// A page kept ready (hidden by a tab switch) closes its session; shown again it
// reads the note back and takes typing again, instead of showing old text and
// dropping what is typed.

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { Activity, useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { setPageView } from "./open-page";
import type { PageSession } from "./page-session";
import { useNoteSession } from "./use-note-session";
import { writeUnsavedNow } from "./unsaved";

const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nFirst line\n";

afterEach(() => {
  cleanup();
  writeUnsavedNow();
});

describe("a page kept ready", () => {
  it("is written when put away and takes typing again when shown", async () => {
    const vault = new MemoryVault({ "library/notes.md": PAGE });
    const seen: { body?: string; session?: PageSession | null } = {};
    function Probe() {
      const { loaded, session } = useNoteSession(vault, "library/notes.md");
      seen.body = loaded?.body;
      seen.session = session.current;
      return null;
    }
    const ui = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const view = render(ui("visible"));
    await waitFor(() => expect(seen.body).toBe("First line\n"));

    // Typed, then the tab is put away: the text is written.
    seen.session!.editBody("Typed while shown\n");
    view.rerender(ui("hidden"));
    await waitFor(async () => expect((await vault.read("library/notes.md")).text).toContain("Typed while shown"));

    // Shown again: the page has what was written and a session that takes edits.
    view.rerender(ui("visible"));
    await waitFor(() => expect(seen.body).toBe("Typed while shown\n"));
    await act(async () => {
      seen.session!.editBody("Typed after coming back\n");
      await seen.session!.flush();
    });
    expect((await vault.read("library/notes.md")).text).toContain("Typed after coming back");
  });

  it("comes back at the place the reader was, which a hidden page no longer knows", async () => {
    const vault = new MemoryVault({ "library/notes.md": PAGE });
    const seen: { scroll?: number } = {};
    let box: HTMLElement;
    function Probe() {
      const { loaded, session } = useNoteSession(vault, "library/notes.md");
      seen.scroll = loaded?.keep?.scroll;
      useEffect(() => {
        // As in a browser: out of sight, a box is scrolled to its top.
        if (loaded) setPageView(session.current!, () => ({ caret: null, scroll: box.style.display === "none" ? 0 : 250 }));
      }, [loaded, session]);
      return <main ref={(el) => void (el && (box = el))} />;
    }
    const ui = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const view = render(ui("visible"));
    await act(async () => {});
    view.rerender(ui("hidden"));
    view.rerender(ui("visible"));
    await waitFor(() => expect(seen.scroll).toBe(250));
  });

  it("shows a page renamed while it was hidden, without an error", async () => {
    const vault = new MemoryVault({ "library/notes.md": PAGE });
    const seen: { body?: string; error?: string | null; errors: string[] } = { errors: [] };
    function Probe({ path }: { path: string }) {
      const { loaded, error } = useNoteSession(vault, path);
      seen.body = loaded?.body;
      seen.error = error;
      if (error) seen.errors.push(error);
      return null;
    }
    const ui = (mode: "visible" | "hidden", path: string) => (
      <Activity mode={mode}>
        <Probe path={path} />
      </Activity>
    );
    const view = render(ui("visible", "library/notes.md"));
    await waitFor(() => expect(seen.body).toBe("First line\n"));

    view.rerender(ui("hidden", "library/notes.md"));
    // Renamed while hidden: the tab now names the new path.
    const { note } = await vault.rename("library/notes.md", "Renamed notes");
    expect(note.meta.path).not.toBe("library/notes.md");
    view.rerender(ui("hidden", note.meta.path));
    view.rerender(ui("visible", note.meta.path));
    await waitFor(() => expect(seen.body).toBe("First line\n"));
    // Let any stale read from the old path answer.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(seen.body).toBe("First line\n");
    expect(seen.error).toBeNull();
    // Not even for a moment: the page was never "could not be opened".
    expect(seen.errors).toEqual([]);
  });
});
