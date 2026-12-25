// How the window asks the app about a smart page: one command per kind of
// thing (`app/src-tauri/src/smart/commands.rs`), each a one-to-one wrapper.
// The frame itself has no way to any of them; only the host code in the
// window (`bridge-host.ts`) calls them, for the page it made the frame for.

import { invoke } from "@tauri-apps/api/core";

import { BRIDGE_ERROR_CODES, bridgeError, type BridgeError, type ErrorLog, type ErrorReport, type PageSetting, type SettingValue } from "../../lib/vault/smart-types";
import type { CommitInfo } from "../../lib/vault/types";
import type { VaultCall } from "./schema";
import { sharedReads } from "./shared-reads";

/** What a project says about smart pages: follow the vault, or its own on or off. */
export type ProjectSmart = "vault" | "on" | "off";

/** What the window needs to show a smart page. */
export interface PageInfo {
  id: string;
  path: string;
  title: string;
  /** The folder is there with an index.html in it. */
  ready: boolean;
  height: number | null;
  maxHeight: number | null;
  problems: string[];
  /** The page may show pictures from the web. */
  webImages: boolean;
  /** The named views the manifest offers (`![[Page#name]]`), and the file each is drawn from when it is not the main page. */
  views: { name: string; title: string | null; entry: string | null }[];
  /** What a person may change without the code, with the values that hold. */
  settings?: PageSetting[];
}

/** Who made a smart page, and whether it waits for a person's "Allow to run". */
export interface Trust {
  /** The agent's client name, when an agent made the page. */
  madeBy: string | null;
  /** History is off, so nothing says who made the page, and agents are held to Review. */
  unknownMaker?: boolean;
  /** The page's files were written as plain files, not through KastenFlow (an agent's file tools, a sync tool, a script). */
  writtenOutside?: boolean;
  /** The code was not made or allowed on this computer: it came with a sync, an import or another program. */
  elsewhere?: boolean;
  /** This computer has not been told that the vault's smart pages may run, so every one of them waits. */
  vaultBlocked?: boolean;
  needsAllow: boolean;
  allowed: boolean;
  /** It was allowed, and its code is not what was allowed any more. */
  changed?: boolean;
  /** This code began to start in an earlier run of the app and never finished, so it is held back until a person says so. */
  unfinished?: boolean;
  /** A stamp of the page's code as it is now: a page that is open loads again when it differs. Empty when the folder could not be read. */
  code?: string;
  /** The same with the page's settings in it: what "Allow to run" is given for. */
  stamp?: string;
}

/** What putting the code back as an earlier version changed (paths in the vault). */
export interface Restored {
  written: string[];
  trashed: string[];
  /** The commit it made, which Undo takes back; none when nothing changed. */
  commit: string | null;
}

export interface SmartBackend {
  /** Begins a frame for the page at `page`: the secret its address, and everything it loads, carry. */
  openFrame(page: string): Promise<string>;
  /** Ends a frame: nothing is served for its secret any more and its calls are refused. */
  closeFrame(frame: string): Promise<void>;
  /** The frame's document has loaded, so its code returned: nothing of this start is left unfinished. */
  frameLoaded?(page: string, frame: string): Promise<void>;
  /** A person's "Try again" for a page that is held back because it did not finish starting. */
  runAgain?(page: string): Promise<void>;
  /** Keeps a person's value for one of the page's settings; null puts it back to its default. */
  setSetting?(page: string, key: string, value: SettingValue | null): Promise<unknown>;
  /** The address of a frame, where it is not the app's own (`frameUrl`): the design page has no app behind it. */
  address?(frame: string, pageId: string, entry: string): string;
  /** One call that reads or changes the vault, for the page at `page`, made by the frame with the secret `frame`. Resolves the answer; rejects with a `BridgeError`. */
  call(page: string, call: VaultCall, frame: string): Promise<unknown>;
  /** Keeps an error the kit caught; gives the log as it is now. */
  report(page: string, report: ErrorReport, frame: string): Promise<ErrorLog>;
  errors(page: string): Promise<ErrorLog>;
  clearErrors(page: string): Promise<void>;
  info(page: string): Promise<PageInfo>;
  /** A person's choice, made in the window: the page may or may not show pictures from the web. `stamp` is the code it is on screen with (`Trust.stamp`): other code gets no leave. */
  setWebImages(page: string, allow: boolean, stamp?: string): Promise<void>;
  /** Who made the page and whether a person has to allow it to run. */
  trust(page: string): Promise<Trust>;
  /** A person's "Allow to run" for the page. `stamp` is the one `trust` gave with the question: code that changed since is not allowed by it. */
  allowRun(page: string, stamp?: string): Promise<void>;
  /** Whether smart pages run for the page at `page` (its project's choice, else the vault's plugin); with no page, the vault's plugin. Off until a person turns the plugin on. */
  runEnabled(page?: string): Promise<boolean>;
  /** Turns the Smart pages plugin on or off for the vault; off ends the frames it is off for. */
  setRunEnabled(on: boolean): Promise<void>;
  /** What each project says of its own (`on` or `off`), by folder name; a project that follows the vault is not listed. */
  projectSettings(): Promise<Record<string, "on" | "off">>;
  /** A project's own choice: `vault` follows the vault. */
  setProjectSetting(project: string, setting: ProjectSmart): Promise<void>;
  /** The commits that changed the page's code folder, newest first. */
  history(page: string, limit?: number): Promise<CommitInfo[]>;
  /** Puts the code back as it was at the commit `rev`: a new commit, never a rewrite. */
  restoreVersion(page: string, rev: string): Promise<Restored>;
}

/** What a command rejected with, as a bridge error: a `{code, message}` from the app as it is, any other as plain words. */
export function asBridgeError(err: unknown, fallback: BridgeError["code"] = "refused"): BridgeError {
  if (typeof err === "object" && err !== null) {
    const { code, message } = err as { code?: unknown; message?: unknown };
    if (typeof message === "string" && (BRIDGE_ERROR_CODES as readonly unknown[]).includes(code)) return bridgeError(code as BridgeError["code"], message);
    if (err instanceof Error) return bridgeError(fallback, err.message);
  }
  return bridgeError(fallback, typeof err === "string" ? err : "That did not work.");
}

export const tauriSmartBackend: SmartBackend = {
  openFrame: (page) => invoke<string>("smart_frame_open", { page }),
  closeFrame: (frame) => invoke<void>("smart_frame_close", { frame }),
  frameLoaded: (page, frame) => invoke<void>("smart_frame_loaded", { page, frame }),
  runAgain: (page) => invoke<void>("smart_run_again", { page }),
  setSetting: (page, key, value) => invoke("smart_set_setting", { page, key, value }),
  // Blocks that ask the same question of the same vault share one answer.
  call: (page, call, frame) => sharedReads.ask(call, () => invoke("smart_call", { page, frame, call })),
  report: (page, report, frame) => invoke<ErrorLog>("smart_report", { page, frame, report }),
  errors: (page) => invoke<ErrorLog>("smart_errors", { page }),
  clearErrors: (page) => invoke<void>("smart_clear_errors", { page }),
  info: (path) => invoke<PageInfo>("smart_page_info", { path }),
  setWebImages: (page, allow, stamp) => invoke<void>("smart_set_web_images", { page, allow, stamp: stamp ?? null }),
  trust: (page) => invoke<Trust>("smart_trust", { page }),
  allowRun: (page, stamp) => invoke<void>("smart_allow_run", { page, stamp: stamp ?? null }),
  runEnabled: (page) => invoke<boolean>("smart_run_enabled", { page: page ?? null }),
  setRunEnabled: (on) => invoke<void>("smart_set_run_enabled", { on }),
  projectSettings: () => invoke<Record<string, "on" | "off">>("smart_project_settings"),
  setProjectSetting: (project, setting) => invoke<void>("smart_set_project_setting", { project, setting }),
  history: (page, limit) => invoke<CommitInfo[]>("smart_history", { page, limit }),
  restoreVersion: (page, rev) => invoke<Restored>("smart_restore_version", { page, rev }),
};
