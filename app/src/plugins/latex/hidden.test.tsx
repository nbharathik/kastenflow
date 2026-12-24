// An open LaTeX document whose tab is hidden and shown again: it goes on where
// it was left, and what happened to its files meanwhile is taken up.

import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../../features/workspace/store";
import { useDiagnostics } from "./diagnostics";
import { useLatexPrefs } from "./prefs";
import { DOC, event, fakeBackend, INTRO, MAIN } from "./test-support";
import { Workspace } from "./Workspace";

const pdf = vi.hoisted(() => ({ opened: 0, open: 0 }));
vi.mock("./preview/pdf-deps", () => ({
  pdfDeps: {
    open: async () => {
      pdf.opened++;
      pdf.open++;
      return {
        numPages: 2,
        getPage: async () => ({ getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }) }),
        destroy: () => void pdf.open--,
      };
    },
    paint: async () => {},
  },
}));

const toast = vi.fn();
let fake: ReturnType<typeof fakeBackend>;

beforeEach(() => {
  fake = fakeBackend();
  useLatexPrefs.getState().set({ autoBuild: false, treeOpen: true, delayMs: 500 });
  useWorkspace.setState({ toast });
  toast.mockClear();
  pdf.opened = 0;
  pdf.open = 0;
  useDiagnostics.setState({ byDoc: {} });
});
afterEach(cleanup);

async function open(file = MAIN) {
  const tab = (shown: boolean) => (
    <Activity mode={shown ? "visible" : "hidden"}>
      <Workspace backend={fake.backend} doc={DOC} file={file} />
    </Activity>
  );
  const view = render(tab(true));
  await waitFor(() => expect(view.container.querySelector(".cm-content")).not.toBeNull());
  const cm = () => EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-editor")!)!;
  return {
    view,
    text: () => cm().state.doc.toString(),
    type: (words: string) => act(() => cm().dispatch({ changes: { from: 0, insert: words } })),
    undo: () => act(() => void undo(cm())),
    hide: () => act(async () => view.rerender(tab(false))),
    show: () => act(async () => view.rerender(tab(true))),
  };
}

describe("a LaTeX document whose tab was hidden", () => {
  it("is on the same file, with its undo, its outline and its PDF as it was left", async () => {
    const t = await open();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Files in this document" })).getByRole("button", { name: "intro.tex" }));
    await waitFor(() => expect(t.text()).toBe("Intro.\n"));
    act(() => fake.send(event({ state: "done", pdf: true })));
    await waitFor(() => expect(t.view.container.querySelectorAll(".latex-page")).toHaveLength(2));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Zoom in" })));
    await screen.findByText("125 %");
    const [opened, read] = [pdf.opened, fake.backend.readPdf.mock.calls.length];
    t.type("\\section{New}\n");

    await t.hide();
    expect(fake.disk[INTRO], "what was typed a moment ago is saved").toBe("\\section{New}\nIntro.\n");
    await t.show();
    expect(t.text()).toBe("\\section{New}\nIntro.\n");
    expect(screen.getByText("125 %")).toBeTruthy();
    expect([pdf.opened, fake.backend.readPdf.mock.calls.length, pdf.open]).toEqual([opened, read, 1]);
    // The outline still follows what is typed.
    t.type("\\section{Newer}\n");
    expect(await screen.findByRole("button", { name: /Newer/ })).toBeTruthy();
    t.undo();
    t.undo();
    expect(t.text()).toBe("Intro.\n");

    await t.hide();
    await act(async () => t.view.unmount());
    expect(pdf.open, "closed with its tab").toBe(0);
    expect(fake.listeners.size).toBe(0);
  });

  it("shows what changed on disk meanwhile, also what a save merged in, and builds it", async () => {
    const t = await open();
    t.type("% mine\n");
    fake.state.saveAnswer = (path, _base, text) => ({ status: "merged", file: { path, text: `${text}% theirs\n`, hash: "m1" } });
    await t.hide();
    fake.state.saveAnswer = null;
    fake.disk[MAIN] = `% mine\n${"\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n"}% theirs\n`;
    await t.show();
    expect(t.text()).toBe(fake.disk[MAIN]);
    expect(toast).toHaveBeenCalledTimes(1);

    useLatexPrefs.getState().set({ autoBuild: true });
    await t.hide();
    fake.disk[MAIN] += "% an agent's\n";
    await t.show();
    await waitFor(() => expect(t.text()).toContain("% an agent's"));
    await waitFor(() => expect(fake.backend.build).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(toast, "a notice is said once, not each time").toHaveBeenCalledTimes(1);
    // Nothing changed: nothing is built.
    await t.hide();
    await t.show();
    await act(() => new Promise((done) => setTimeout(done, 700)));
    expect(fake.backend.build).toHaveBeenCalledTimes(1);
  });

  it("has what a save merged in as it was hidden also in a file that is not the one shown", async () => {
    const t = await open();
    const files = within(screen.getByRole("navigation", { name: "Files in this document" }));
    const go = (name: string) => act(async () => fireEvent.click(files.getByRole("button", { name })));
    await go("intro.tex");
    await go("main.tex");
    await waitFor(() => expect(t.text()).toContain("Hi"));
    t.type("% mine\n");
    fake.state.saveAnswer = (path, _base, text) => ({ status: "merged", file: { path, text: `${text}% theirs\n`, hash: "m1" } });
    await go("intro.tex");
    await t.hide();
    fake.state.saveAnswer = null;
    fake.disk[MAIN] = `% mine\n${fake.disk[MAIN]}% theirs\n`;
    await t.show();
    await go("main.tex");
    expect(t.text()).toBe(fake.disk[MAIN]);
  });

  it("does not put back an older text that was being read while the person typed", async () => {
    const t = await open();
    await t.hide();
    let answer: () => void = () => {};
    const old = { path: MAIN, text: fake.disk[MAIN]!, hash: "old" };
    fake.backend.source.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve(old))));
    await t.show();
    t.type("% typed\n");
    await waitFor(() => expect(fake.disk[MAIN]).toContain("% typed"), { timeout: 3000 });
    await act(async () => answer());
    expect(t.text()).toContain("% typed");
  });

  it("is tried again when it could not be opened", async () => {
    fake.backend.files.mockRejectedValueOnce("The vault is still opening");
    const tab = (shown: boolean) => (
      <Activity mode={shown ? "visible" : "hidden"}>
        <Workspace backend={fake.backend} doc={DOC} file={MAIN} />
      </Activity>
    );
    const view = render(tab(true));
    await screen.findByText("The vault is still opening");
    await act(async () => view.rerender(tab(false)));
    await act(async () => view.rerender(tab(true)));
    await waitFor(() => expect(view.container.querySelector(".cm-content")?.textContent).toContain("Hi"));
  });
});
