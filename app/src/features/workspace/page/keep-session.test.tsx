// A page kept ready (hidden by a tab switch) keeps its session, and what was
// typed in it is written as it goes; shown again it takes typing again, on the
// file as it is by then.

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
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

    // Shown again: the page is the one it was, and takes edits.
    const was = seen.session;
    view.rerender(ui("visible"));
    expect(seen.session).toBe(was);
    expect(seen.body).toBe("First line\n");
    await act(async () => {
      seen.session!.editBody("Typed after coming back\n");
      await seen.session!.flush();
    });
    expect((await vault.read("library/notes.md")).text).toContain("Typed after coming back");
  });

  it("shows what the file says when it was changed while the page was hidden", async () => {
    const vault = new MemoryVault({ "library/notes.md": PAGE });
    const seen: { body?: string } = {};
    function Probe() {
      seen.body = useNoteSession(vault, "library/notes.md").loaded?.body;
      return null;
    }
    const ui = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const view = render(ui("visible"));
    await waitFor(() => expect(seen.body).toBe("First line\n"));
    view.rerender(ui("hidden"));
    const { hash } = await vault.read("library/notes.md");
    await vault.saveBody("library/notes.md", "Changed elsewhere\n", hash);
    view.rerender(ui("visible"));
    await waitFor(() => expect(seen.body).toBe("Changed elsewhere\n"));
  });

  it("writes to the page it was typed in, however late the save is answered", async () => {
    const other = PAGE.replace("First line", "Other line").replace("PAGE000000001", "PAGE000000002");
    const vault = new MemoryVault({ "library/notes.md": PAGE, "library/other.md": other });
    const save = vault.saveBody.bind(vault);
    let answer = () => {};
    vault.saveBody = async (...args) => {
      await new Promise<void>((go) => (answer = go));
      return save(...args);
    };
    const seen: { body?: string; session?: PageSession | null } = {};
    function Probe({ path }: { path: string }) {
      const { loaded, session } = useNoteSession(vault, path);
      seen.body = loaded?.body;
      seen.session = session.current;
      return null;
    }
    const view = render(<Probe path="library/notes.md" />);
    await waitFor(() => expect(seen.body).toBe("First line\n"));
    seen.session!.editBody("Typed just before leaving\n");
    view.rerender(<Probe path="library/other.md" />);
    await waitFor(() => expect(seen.body).toBe("Other line\n"));
    await act(async () => answer());
    await waitFor(async () => expect((await vault.read("library/notes.md")).text).toContain("Typed just before leaving"));
    expect((await vault.read("library/other.md")).text).toBe(other);
    expect(seen.body).toBe("Other line\n");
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
