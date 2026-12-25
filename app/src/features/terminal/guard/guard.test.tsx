// The person's side of the guardrails, on a stand-in for the app.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { setTerminalBackend, type TerminalBackend } from "../backend";
import { DEMO_COPY, DEMO_SESSION, guardDemo, type GuardDemo } from "../demo/guard";
import type { GuardReport, GuardSession } from "../types";
import { openAgree } from "./agree";
import { ChangesPanel } from "./ChangesPanel";
import { CopyReview } from "./CopyReview";
import { GuardFrame } from "./GuardFrame";
import { setPanel } from "./report";
import { GuardSettings } from "./Settings";
import { SessionBar } from "./SessionBar";
import { barWords, leftToSee } from "./words";

let app: GuardDemo;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  app = guardDemo();
  setTerminalBackend(app as unknown as TerminalBackend);
  const client: VaultClient = new MemoryVault({});
  app.lend(client);
  useWorkspace.setState({ client, toasts: [], notes: [] });
});
afterEach(async () => {
  cleanup();
  // The question draws itself, and fades as it goes.
  await waitFor(() => expect(document.querySelector(".ui-overlay")).toBeNull());
  setTerminalBackend(null);
  setPanel(DEMO_SESSION, { open: null, asked: false, busy: false, conflicts: [] });
});

const panel = (running = false) => render(<ChangesPanel session={DEMO_SESSION} label="Claude Code" running={running} takeFocus onClose={() => {}} />);
const row = (name: RegExp) => screen.getByRole("row", { name });
const group = (name: string) => screen.getByRole("rowgroup", { name });
const notice = () => useWorkspace.getState().toasts.at(-1);

describe("the bar", () => {
  const report = async (more: Partial<GuardReport>): Promise<GuardReport> => ({ ...(await app.report(DEMO_SESSION)), ...more });

  it("counts the changes and those to look at", async () => {
    expect(barWords(await report({ count: 12, toLookAt: 3 }))).toEqual(["12 changes", "3 to look at"]);
    expect(barWords(await report({ count: 1, toLookAt: 0 }))).toEqual(["1 change"]);
  });

  it("says that changes are kept while there are none, and nothing over a shell", async () => {
    expect(barWords(null)).toEqual(["Changes are kept in History"]);
    const none = await report({ count: 0, toLookAt: 0 });
    expect(barWords(none)).toEqual(["Changes are kept in History"]);
    expect(barWords({ ...none, session: { ...none.session, client: "shell" } })).toBeNull();
    expect(barWords({ ...none, count: 2, session: { ...none.session, client: "shell" } })).toEqual(["2 changes"]);
  });

  it("offers the changes and Undo all only once there are some", async () => {
    render(<SessionBar session={DEMO_SESSION} label="Claude Code" running />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(await screen.findByRole("button", { name: "Show changes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo all" })).toBeTruthy();
    expect(screen.getByRole("group").textContent).toContain("Claude Code · 5 changes · 3 to look at");
  });

  it("opens the changes and closes them with Esc, back where the focus was", async () => {
    render(
      <GuardFrame session={DEMO_SESSION} label="Claude Code" running>
        <p>terminal</p>
      </GuardFrame>,
    );
    const show = await screen.findByRole("button", { name: "Show changes" });
    show.focus();
    fireEvent.click(show);
    const box = await screen.findByRole("region", { name: "Changes" });
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Changes" })).toBeNull();
    expect(document.activeElement).toBe(show);
  });
});

describe("what is left from before", () => {
  const session = (id: string, over: Partial<GuardSession>): GuardSession => ({
    id, client: "claude-code", started: 1, ended: 2, cutShort: false, before: "a", after: "b", copy: null, copySettled: false, kept: [], historyMended: 0, ...over,
  });
  const ids = (...all: GuardSession[]) => leftToSee(all).map((s) => s.id);

  it("is the newest one when the app went while it worked, and every copy that waits", () => {
    expect(ids(session("done", {}))).toEqual([]);
    expect(ids(session("cut", { started: 5, cutShort: true }), session("done", {}))).toEqual(["cut"]);
    expect(ids(session("cut", { cutShort: true }), session("later", { started: 5 }))).toEqual([]);
    expect(ids(session("copy", { copy: "/copies/1" }), session("later", { started: 5 }))).toEqual(["copy"]);
    expect(ids(session("runs", { copy: "/copies/1", ended: null }))).toEqual([]);
    expect(ids(session("settled", { copy: "/copies/1", copySettled: true }))).toEqual([]);
  });
});

describe("the changes", () => {
  it("lists what was done past the tools first, then the rest by how it came about", async () => {
    panel();
    await screen.findByRole("grid");
    expect(screen.getAllByRole("rowgroup").map((g) => g.getAttribute("aria-label"))).toEqual(["To look at", "Through KastenFlow", "Put back"]);
    expect(within(group("Put back")).getByText("It was deleted")).toBeTruthy();
    expect(screen.getByText("Either agent may have made this")).toBeTruthy();
    expect(screen.getByText("It rewrote the history. KastenFlow put it back.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "2 wait in Review" })).toBeTruthy();
  });

  it("restores one through the vault, and Undo in the notice puts it back", async () => {
    panel();
    await screen.findByRole("grid");
    fireEvent.click(within(row(/^Reading list/)).getByRole("button", { name: "Restore" }));
    expect(within(group("Looked at")).getByText("Restored")).toBeTruthy();
    await waitFor(() => expect(notice()?.text).toBe("Restored “Reading list”"));
    expect(app.did).toEqual(["undo guard-0"]);
    await act(async () => void (await notice()!.action!.run()));
    expect(app.did).toEqual(["undo guard-0", "undo undo-0"]);
    await waitFor(() => expect(within(group("To look at")).getByText("Reading list")).toBeTruthy());
  });

  it("keeps one with A and goes on to the next", async () => {
    panel();
    const list = await screen.findByRole("grid");
    list.focus();
    fireEvent.click(within(row(/^Reading list/)).getByText("Reading list"));
    fireEvent.keyDown(list, { key: "a" });
    await waitFor(() => expect(app.did).toEqual(["keep guard-0"]));
    expect(within(group("Looked at")).getByText("Kept")).toBeTruthy();
    expect(document.getElementById(list.getAttribute("aria-activedescendant")!)?.textContent).toContain("Meeting notes");
  });

  it("shows a change as it was again when it could not be kept", async () => {
    app.keep = async () => {
      throw new Error("The disk is full");
    };
    panel();
    await screen.findByRole("grid");
    fireEvent.click(within(row(/^Reading list/)).getByRole("button", { name: "Keep" }));
    await waitFor(() => expect(notice()?.text).toBe("Could not keep “Reading list”: The disk is full"));
    expect(within(group("To look at")).getByText("Reading list")).toBeTruthy();
  });

  it("undoes them all, names what had to stay, and takes the undo back", async () => {
    render(
      <GuardFrame session={DEMO_SESSION} label="Claude Code" running>
        <p>terminal</p>
      </GuardFrame>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Undo all" }));
    await waitFor(() => expect(notice()?.text).toBe("3 changes undone, 1 could not be. Claude Code still runs and may change more"));
    const left = await screen.findByRole("region", { name: "Not undone" });
    expect(left.textContent).toContain("Weekly plan");
    expect(left.textContent).toContain("The same lines were edited later.");
    await act(async () => void (await notice()!.action!.run()));
    expect((await app.report(DEMO_SESSION)).changes.some((c) => c.undone)).toBe(false);
    expect(screen.queryByRole("region", { name: "Not undone" })).toBeNull();
  });
});

describe("a copy", () => {
  const review = (running = false) => {
    const onClose = vi.fn();
    render(<CopyReview session={DEMO_COPY} label="Codex" running={running} onClose={onClose} />);
    return onClose;
  };

  it("asks which side stays before anything is brought in", async () => {
    const onClose = review();
    const bring = () => screen.getByRole<HTMLButtonElement>("button", { name: /^Bring in/ });
    await screen.findByRole("grid");
    expect(bring().disabled).toBe(true);
    expect(within(group("Never brought in")).getByText("config.json")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use the agent's" }));
    expect(bring().textContent).toBe("Bring in 3 changes");
    fireEvent.click(bring());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(app.did).toEqual(['apply {"library/reading-list.md":"agent"}']);
    expect(notice()?.text).toBe("Brought in 3 changes");
    expect(notice()?.action?.label).toBe("Undo");
  });

  it("asks before it lets them go, and waits for the agent to end", async () => {
    review();
    fireEvent.click(await screen.findByRole("button", { name: "Let them go" }));
    expect(app.did).toEqual([]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Let them go" }));
    await waitFor(() => expect(app.did).toEqual(["discard"]));
    cleanup();
    app = guardDemo();
    setTerminalBackend(app as unknown as TerminalBackend);
    review(true);
    expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Let them go" })).disabled).toBe(true);
  });
});

describe("the question before the first agent", () => {
  it("shows the files, writes them on Start and is not asked twice", async () => {
    const answer = openAgree();
    const dialog = await screen.findByRole("dialog", { name: "Let agents work in this vault?" });
    fireEvent.click(await within(dialog).findByRole("button", { name: /AGENTS\.md/ }));
    expect(within(dialog).getByRole("table", { name: "What is written to AGENTS.md" })).toBeTruthy();
    expect(dialog.textContent).toContain("History does not hold 3 files here");
    expect(app.did).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    expect(await answer).toBe(true);
    expect(app.did).toEqual(["agree"]);
    expect(await openAgree()).toBe(true);
  });

  it("names what the vault itself starts, and says yes to just that", async () => {
    app = guardDemo({ starts: [{ path: ".mcp.json", setting: "mcpServers.a", text: "npx -y thing" }] });
    const seen: unknown[] = [];
    const agree = app.agree;
    app.agree = async (mark) => (seen.push(mark), agree(mark));
    setTerminalBackend(app as unknown as TerminalBackend);
    const answer = openAgree();
    const list = await screen.findByRole("list", { name: "This vault also starts these programs" });
    expect(list.textContent).toContain("npx -y thing");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await answer).toBe(true);
    expect(seen).toEqual(["mark"]);
  });

  it("writes nothing on Not now", async () => {
    const answer = openAgree();
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(await answer).toBe(false);
    expect(app.did).toEqual([]);
  });

  it("names a file that cannot be read, and what to do", async () => {
    app.guardPreview = async () => [{ path: ".claude/settings.json", about: "Settings.", state: "unreadable", before: "{", after: "{" }];
    const answer = openAgree();
    expect((await screen.findByRole("alert")).textContent).toContain(".claude/settings.json has a mistake in it");
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await answer;
  });
});

describe("the settings", () => {
  it("take the files for agents out, and Undo writes them again", async () => {
    app = guardDemo({ agreed: true });
    setTerminalBackend(app as unknown as TerminalBackend);
    render(<GuardSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Take them out" }));
    await waitFor(() => expect(notice()?.text).toBe("Took the files for agents out"));
    expect(await screen.findByRole("button", { name: "Write them" })).toBeTruthy();
    await act(async () => void (await notice()!.action!.run()));
    expect(app.did).toEqual(["remove", "agree"]);
    expect(await screen.findByRole("button", { name: "Write again" })).toBeTruthy();
  });
});
