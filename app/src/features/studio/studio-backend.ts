// How the window asks the app about a Studio: one command per kind of thing
// (`app/src-tauri/src/studio/commands.rs`). The frame is the smart pages' frame, so this answers the
// same `SmartBackend` the frame's host (`SmartFrame`, `BridgeHost`) is built on; what a Studio does
// not have (pictures from the web, a code editor, the smart plugin) is refused here.

import { invoke } from "@tauri-apps/api/core";

import type { ErrorLog, ErrorReport } from "../../lib/vault/smart-types";
import type { SmartBackend } from "../smart/backend";
import type { VaultCall } from "../smart/schema";

/** A file of a Studio, by its path inside the project's folder. */
export interface StudioFile {
  path: string;
  size: number;
}

/** What the window needs to show a Studio. */
export interface StudioPageInfo {
  /** The id the frame's address is made with. */
  id: string;
  folder: string;
  path: string;
  title: string;
  /** The page has an `app/index.html` to show. */
  ready: boolean;
  problems: string[];
  files: StudioFile[];
  totalBytes: number;
  apps: { name: string; dir: string }[];
  /** The hash of all the code as it is now: what "Allow to run" is for. */
  hash: string;
  /** A person allowed exactly this code. */
  allowed: boolean;
  /** This code began to load in an earlier run of the app and never finished: it may have frozen the window. It is not started again unasked. */
  unfinished: boolean;
}

export interface Starter {
  id: string;
  name: string;
  about: string;
}

const no = <T>(): Promise<T> => Promise.reject(new Error("A Studio does not do that."));

/** The frame's host talks to the app through this. `page` is the Studio's project page path. */
export const studioBackend: SmartBackend = {
  openFrame: (page) => invoke<string>("studio_frame_open", { project: page }),
  closeFrame: (frame) => invoke<void>("studio_frame_close", { frame }),
  call: (page: string, call: VaultCall, frame: string) => invoke("studio_call", { page, frame, call }),
  report: (page: string, report: ErrorReport, frame: string) => invoke<ErrorLog>("studio_report", { page, frame, report }),
  errors: (page) => invoke<ErrorLog>("studio_errors", { page }),
  clearErrors: (page) => invoke<void>("studio_clear_errors", { page }),
  info: () => no(),
  setWebImages: () => no(),
  trust: () => no(),
  allowRun: () => no(),
  runEnabled: () => Promise.resolve(true),
  setRunEnabled: () => no(),
  projectSettings: () => Promise.resolve({}),
  setProjectSetting: () => no(),
  history: () => Promise.resolve([]),
  restoreVersion: () => no(),
};

export const studioInfo = (project: string) => invoke<StudioPageInfo>("studio_info", { project });
export const studioReadFile = (project: string, path: string) => invoke<string>("studio_read_file", { project, path });
export const studioAllowRun = (project: string, hash: string) => invoke<void>("studio_allow_run", { project, hash });
/** The frame's document loaded, so the code returned: nothing of this Studio is left unfinished. */
export const studioFrameLoaded = (frame: string) => invoke<void>("studio_frame_loaded", { frame });
/** "Run anyway": the person looked at a Studio that did not finish loading last time and chose to start it. */
export const studioRunAnyway = (project: string) => invoke<void>("studio_run_anyway", { project });
export const studioStarters = () => invoke<Starter[]>("studio_starters");
export const studioCreate = (title: string, starter: string | null) => invoke<{ path: string; folder: string; title: string }>("studio_create", { title, starter });
