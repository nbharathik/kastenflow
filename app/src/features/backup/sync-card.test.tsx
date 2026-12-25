// The sync card in Settings: not set up it offers one thing; set up it says
// where the vault syncs to, how that stands, and tests the way there.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api")>()), canBackUp: () => true }));

import type { VaultStatus } from "../../lib/vault/types";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { SyncCard } from "./SyncCard";
import { useBackupStatus } from "./use-backup-status";
import { useBackupWizard } from "./wizard/state";

const answers: Record<string, unknown> = {};
const vault = (over: Partial<VaultStatus> = {}): VaultStatus => ({
  name: "Notes",
  root: "/n",
  history: true,
  remote: "https://github.com/ada/notes.git",
  backup: { state: "ok", lastPush: Date.now() - 120_000, failures: 0, lastError: null },
  pending: 0,
  ...over,
});
const signedIn = (yes: boolean) => ({ login: yes ? "ada" : null, signedIn: yes, canSignIn: true, suggested: "notes" });

beforeEach(() => {
  for (const name of Object.keys(answers)) delete answers[name];
  answers.github_account = signedIn(true);
  invoke.mockReset();
  invoke.mockImplementation(async (name: string) => answers[name]);
  useWorkspace.setState({ toast: vi.fn(), client: { kind: "vault", status: async () => useVaultStatus.getState().status } as never });
  useBackupStatus.setState({ status: null });
  useBackupWizard.getState().reset();
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null });
});

describe("the sync card", () => {
  it("offers the guided setup, straight at the sign-in, while there is no repository", async () => {
    useVaultStatus.setState({ status: vault({ remote: null, backup: { state: "off", lastPush: null, failures: 0, lastError: null } }) });
    render(<SyncCard />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Set up GitHub sync" }));
    await waitFor(() => expect(useBackupWizard.getState()).toMatchObject({ open: true, step: "signin", where: "github" }));
  });

  it("says where, who and how, and what a test of the connection found", async () => {
    useVaultStatus.setState({ status: vault() });
    answers.github_repo_check = { exists: true, visibility: "private", protection: { state: "protected", reason: null }, empty: false, content: "thisVault", writable: true };
    render(<SyncCard />);
    expect(await screen.findByText("Signed in as ada")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ada/notes" })).toBeTruthy();
    expect(screen.getByText("Up to date")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Test connection" })));
    expect(invoke).toHaveBeenCalledWith("github_repo_check", { repo: "ada/notes" });
    expect(screen.getByText(/^Reached ada\/notes in .* It is private\. This sign-in may write to it\.$/)).toBeTruthy();
  });

  it("asks an address nobody said yes to nothing at all", () => {
    useVaultStatus.setState({ status: vault({ remote: "https://git.example.com/x.git", backup: { state: "unconfirmed", lastPush: null, failures: 0, lastError: null } }) });
    render(<SyncCard />);
    expect(screen.getByRole("button", { name: "Sync there" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Test connection" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
  });

  it("starts the sign-in from where it is missing", async () => {
    answers.github_account = signedIn(false);
    answers.github_sign_in_start = { userCode: "ABCD-1234", verificationUri: "https://github.com/login/device", expiresIn: 900 };
    useVaultStatus.setState({ status: vault({ backup: { state: "failing", lastPush: null, failures: 3, lastError: "GitHub no longer takes the sign-in saved on this computer." } }) });
    render(<SyncCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    expect((await screen.findByLabelText("Sign-in code")).textContent).toBe("ABCD-1234");
  });
});
