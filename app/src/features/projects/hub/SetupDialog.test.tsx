// The setups for a project that is there: what each would make, and adding one
// in one step that Undo takes back.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppliedSetup, SetupInfo, SetupPlan, SetupTarget } from "../../../lib/vault/project-types";
import type { Undone, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { fileOf } from "./hub-test-kit";
import { SetupDialog } from "./SetupDialog";
import { projectNote } from "./test-support";

const SETUPS: SetupInfo[] = [
  { id: "research", icon: "🔬", name: "Research", summary: "A reading list, questions and a whiteboard.", files: [], tags: [] },
  { id: "presentation", icon: "🎤", name: "Presentation", summary: "An outline, notes and a deck.", files: [], tags: [] },
];

const THESIS = { folder: "thesis", title: "Thesis" };

function planFor(id: string, target: SetupTarget): SetupPlan {
  const title = target.kind === "new" ? target.title : target.folder;
  const folder = title.toLowerCase().replace(/\s+/g, "-");
  const base = `projects/${folder}`;
  return {
    projectPath: `${base}/_project.md`,
    home: `${base}/pages/Reading list.md`,
    create: id === "research" ? [`${base}/pages/Reading list.md`, `${base}/pages/Questions.md`, `${base}/map.canvas`] : [`${base}/pages/Outline.md`, `${base}/talk.deck`],
    keep: [`${base}/_project.md`],
    props: [],
  };
}

function fake(extra: Record<string, unknown> = {}) {
  const client = {
    label: "test-vault",
    kind: "vault",
    listSetups: vi.fn(async () => SETUPS),
    previewSetup: vi.fn(async (id: string, target: SetupTarget) => planFor(id, target)),
    applySetup: vi.fn(async (id: string, target: SetupTarget): Promise<AppliedSetup> => {
      const plan = planFor(id, target);
      return { projectPath: plan.projectPath, home: plan.home, written: plan.create, kept: [], commit: "abc123" };
    }),
    undoCommit: vi.fn(async (commit: string): Promise<Undone> => ({ reverted: [commit], conflict: null })),
    create: vi.fn(async (draft: { title: string }) => fileOf(projectNote(draft.title.toLowerCase(), draft.title))),
    // Undo looks first whether the project is still as it was made.
    read: vi.fn(async (path: string) => fileOf(projectNote(path.split("/")[1]!, "Thesis"))),
    trash: vi.fn(async () => "trashed-1"),
    list: vi.fn(async () => []),
    ...extra,
  };
  useWorkspace.setState({ client: client as unknown as VaultClient, ready: true, notes: [], ...derive(initialLayout()), toasts: [], stack: [], stackOpen: false });
  return client;
}

const add = () => screen.getByRole("button", { name: "Add to the project" }) as HTMLButtonElement;
const toasts = () => useWorkspace.getState().toasts;

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe("the dialog with every setup", () => {
  it("offers the setups with the first one chosen and the keyboard on it", async () => {
    fake();
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    const choices = within(await screen.findByRole("radiogroup", { name: "Start from" }));
    await waitFor(() => expect(choices.getAllByRole("radio").map((r) => r.querySelector(".kasten-hub-setup-name")!.textContent)).toEqual(["Research", "Presentation"]));
    const first = choices.getByRole("radio", { name: /Research/ });
    expect(first.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(first);
    expect(add().disabled).toBe(false);
  });

  it("shows what a setup would make before anything is written", async () => {
    const client = fake();
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    const plan = within(screen.getByRole("region", { name: "What it makes" }));
    expect(await plan.findByText("It makes: 2 pages and 1 whiteboard.")).toBeTruthy();
    expect(client.previewSetup).toHaveBeenLastCalledWith("research", { kind: "existing", folder: "thesis" });
    expect(plan.getByText("Reading list, Questions")).toBeTruthy();
    expect(plan.getByText("map")).toBeTruthy();
    await waitFor(() => expect(client.previewSetup).toHaveBeenLastCalledWith("research", { kind: "existing", folder: "thesis" }));
    fireEvent.click(screen.getByRole("radio", { name: /Presentation/ }));
    expect(await plan.findByText("It makes: 1 page and 1 deck.")).toBeTruthy();
    expect(client.applySetup).not.toHaveBeenCalled();
    expect(client.create).not.toHaveBeenCalled();
  });

  it("moves between the choices with the arrow keys", async () => {
    fake();
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    const first = await screen.findByRole("radio", { name: /Research/ });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: /Presentation/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: /Research/ }).tabIndex).toBe(-1);
    // The focus follows the choice.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Presentation/ })));
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowLeft" });
    expect(screen.getByRole("radio", { name: /Research/ }).getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Research/ })));
  });

  it("says why a setup is refused and does not let it be added", async () => {
    fake({
      previewSetup: vi.fn(async () => {
        throw new Error("No project called thesis");
      }),
    });
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    expect(await screen.findByText("No project called thesis")).toBeTruthy();
    expect(add().disabled).toBe(true);
  });

  it("adds a setup in one step, stays in the project, and Undo takes the commit back", async () => {
    const client = fake();
    const onClose = vi.fn();
    render(<SetupDialog project={THESIS} onClose={onClose} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    await screen.findByText("It makes: 2 pages and 1 whiteboard.");
    fireEvent.click(add());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(client.applySetup).toHaveBeenCalledTimes(1);
    expect(client.applySetup).toHaveBeenCalledWith("research", { kind: "existing", folder: "thesis" });
    expect(useWorkspace.getState().place.view).toBe("home");
    expect(toasts().at(-1)?.text).toBe("Added Research to “Thesis”");
    toasts().at(-1)!.action!.run();
    await waitFor(() => expect(client.undoCommit).toHaveBeenCalledWith("abc123"));
    await waitFor(() => expect(toasts().at(-1)?.text).toBe("Took Research back out of “Thesis”"));
  });

  it("does not say the project is gone when Undo was refused", async () => {
    fake({ undoCommit: vi.fn(async () => ({ reverted: [], conflict: { commit: "x", summary: "edit", path: "projects/thesis/pages/Plan.md", detail: "Edited since" } })) });
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    fireEvent.click(add());
    await waitFor(() => expect(toasts().at(-1)?.text).toBe("Added Research to “Thesis”"));
    toasts().at(-1)!.action!.run();
    await waitFor(() => expect(toasts().at(-1)?.text).toBe("Not undone: projects/thesis/pages/Plan.md changed since (edited since)."));
    expect(toasts().map((t) => t.text)).not.toContain("Took Research back out of “Thesis”");
  });

  it("offers no Undo for a vault without history", async () => {
    fake({
      applySetup: vi.fn(async (id: string, target: SetupTarget) => ({ ...(await Promise.resolve(planFor(id, target))), written: [], kept: [], commit: null })),
    });
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    fireEvent.click(add());
    await waitFor(() => expect(toasts().at(-1)?.text).toBe("Added Research to “Thesis”"));
    expect(toasts().at(-1)?.action).toBeUndefined();
  });

  it("stays open and says why when the core refuses", async () => {
    const onClose = vi.fn();
    fake({
      applySetup: vi.fn(async () => {
        throw new Error("That project is gone");
      }),
    });
    render(<SetupDialog project={THESIS} onClose={onClose} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Research/ }));
    fireEvent.click(add());
    await waitFor(() => expect(toasts().at(-1)?.text).toBe("That project is gone"));
    expect(onClose).not.toHaveBeenCalled();
    expect(add().disabled).toBe(false);
  });

  it("closes on Escape and on Cancel without making anything", async () => {
    const client = fake();
    const onClose = vi.fn();
    render(<SetupDialog project={THESIS} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(client.create).not.toHaveBeenCalled();
    expect(client.applySetup).not.toHaveBeenCalled();
  });

  it("says why when the setups cannot be listed", async () => {
    fake({
      listSetups: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    render(<SetupDialog project={THESIS} onClose={() => {}} />);
    expect(await screen.findByText("offline")).toBeTruthy();
    expect(add().disabled).toBe(true);
  });
});
