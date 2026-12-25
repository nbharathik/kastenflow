// Settings → Backup: each option writes the vault's settings through the
// client, and keeps the other settings as they were.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../../backup/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../backup/api")>()), canBackUp: () => true }));
vi.mock("./SafetyRows", () => ({ SafetyRows: () => null }));
vi.mock("../../../backup/SyncCard", () => ({ SyncCard: () => null }));
vi.mock("../VaultSafety", () => ({ VaultSafety: () => null }));

import { WHEN } from "../../../backup/schedule";
import { useWorkspace } from "../../store";
import { BackupSettings } from "./BackupSettings";

const config = { git: { push_delay_seconds: 120, push_interval_minutes: 60, other: 1 }, backup: { get_latest: "auto", fetch_interval: 15, keep_files: 7, other: "kept" } };
const setConfig = vi.fn(async () => {});

beforeEach(() => {
  setConfig.mockClear();
  useWorkspace.setState({ client: { kind: "desktop", getConfig: async () => structuredClone(config), setConfig } as never });
});
afterEach(cleanup);

const written = () => (setConfig.mock.calls.at(-1) as unknown as [typeof config])[0];

describe("Settings → Backup options", () => {
  it("writes When to back up as the two numbers, keeping the rest of the git settings", async () => {
    render(<BackupSettings />);
    fireEvent.click(await screen.findByRole("radio", { name: "Every hour" }));
    await waitFor(() => expect(setConfig).toHaveBeenCalled());
    expect(written().git).toMatchObject({ ...WHEN.hourly, other: 1 });
    fireEvent.click(screen.getByRole("radio", { name: "Only when I close or by hand" }));
    await waitFor(() => expect(setConfig).toHaveBeenCalledTimes(2));
    expect(written().git).toMatchObject(WHEN.hand);
  });

  it("writes Changes from other computers and how often to look", async () => {
    render(<BackupSettings />);
    fireEvent.click(await screen.findByRole("radio", { name: "Ask me" }));
    await waitFor(() => expect(setConfig).toHaveBeenCalled());
    expect(written().backup).toMatchObject({ get_latest: "ask", fetch_interval: 15, other: "kept" });
    const minutes = screen.getByLabelText("Minutes between looks at the backup");
    fireEvent.change(minutes, { target: { value: "30" } });
    fireEvent.blur(minutes);
    await waitFor(() => expect(setConfig).toHaveBeenCalledTimes(2));
    expect(written().backup).toMatchObject({ fetch_interval: 30 });
    fireEvent.click(screen.getByRole("radio", { name: "Only by hand" }));
    await waitFor(() => expect(setConfig).toHaveBeenCalledTimes(3));
    expect(written().backup).toMatchObject({ get_latest: "manual" });
  });

  it("writes how many backup files to keep, between 3 and 60", async () => {
    render(<BackupSettings />);
    const keep = await screen.findByLabelText("How many backup files to keep");
    fireEvent.change(keep, { target: { value: "20" } });
    fireEvent.blur(keep);
    await waitFor(() => expect(setConfig).toHaveBeenCalled());
    expect(written().backup).toMatchObject({ keep_files: 20 });
    fireEvent.change(keep, { target: { value: "500" } });
    fireEvent.keyDown(keep, { key: "Enter" });
    await waitFor(() => expect(setConfig).toHaveBeenCalledTimes(2));
    expect(written().backup).toMatchObject({ keep_files: 60 });
  });

  it("keeps what is typed as a draft: 1 then 5 is 15, saved once on leaving the box", async () => {
    render(<BackupSettings />);
    const keep = await screen.findByLabelText("How many backup files to keep");
    fireEvent.change(keep, { target: { value: "1" } });
    fireEvent.change(keep, { target: { value: "15" } });
    expect(setConfig).not.toHaveBeenCalled();
    fireEvent.blur(keep);
    await waitFor(() => expect(setConfig).toHaveBeenCalledTimes(1));
    expect(written().backup).toMatchObject({ keep_files: 15 });
    expect((keep as HTMLInputElement).value).toBe("15");
  });

  it("puts the saved number back when the box is left empty", async () => {
    render(<BackupSettings />);
    const keep = (await screen.findByLabelText("How many backup files to keep")) as HTMLInputElement;
    fireEvent.change(keep, { target: { value: "" } });
    fireEvent.blur(keep);
    expect(keep.value).toBe("7");
    expect(setConfig).not.toHaveBeenCalled();
    const minutes = screen.getByLabelText("Minutes between looks at the backup") as HTMLInputElement;
    fireEvent.change(minutes, { target: { value: "" } });
    fireEvent.blur(minutes);
    expect(minutes.value).toBe("15");
    expect(setConfig).not.toHaveBeenCalled();
  });
});
