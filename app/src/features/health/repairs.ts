// What a repair on the health page does, said before it is done, and doing it.
// Every repair is an operation the app already has, with its own Undo: the
// trash (a conflict copy), making a page (a link that leads nowhere) and
// drawing a diagram's picture again. Planning reads nothing and writes nothing.

import { drawAgainLater, useDiagramHost } from "../diagrams/host-store";
import type { VaultClient } from "../../lib/vault/types";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { useHealth } from "./health-store";
import type { Repair } from "./health-sections";
import { untouched } from "../workspace/undo";

export interface RepairContext {
  /** Whether the diagram editor is installed; null while that is not known. */
  editorInstalled: boolean | null;
}

export interface RepairPlan {
  /** What it will do, a sentence each. */
  will: string[];
  /** What stays as it is. */
  leaves: string;
  /** How to take it back. */
  undo: string;
  /** Why it cannot be done now; null when it can. */
  blocked: string | null;
  /** What has to be typed first, and where it is said how. */
  ask?: { label: string; placeholder: string };
  /** Does it, with what was typed. Resolves to a sentence about what was done; throws the reason when it is blocked or fails. */
  apply(typed?: string): Promise<string>;
}

function trashCopy(copy: string, original: string | null): RepairPlan {
  return {
    will: [`Move “${copy}” to the trash.`],
    leaves: original ? `“${original}” is not touched.` : "The page it came from is not at its old place, so the copy is the only one left to read: look at it first. Nothing else changes.",
    undo: "Undo in the notice brings the copy back, and so does Restore in the trash.",
    blocked: null,
    async apply() {
      const trashed = await useWorkspace.getState().trash(copy);
      if (!trashed) throw new Error("The copy could not be moved to the trash.");
      return "Moved the copy to the trash.";
    },
  };
}

function createPage(title: string, project: string | null): RepairPlan {
  return {
    will: [`Make an empty page called “${title}” ${project ? `in the project “${project}”` : "in the library"}.`, `Links to “${title}” then lead to it.`],
    leaves: "No other page changes.",
    undo: "Undo in the notice moves the new page to the trash.",
    blocked: null,
    async apply() {
      const made = await useWorkspace.getState().create({ kind: "page", title, project }, false);
      if (!made) throw new Error(`The page “${title}” could not be made.`);
      const { toast, trash } = useWorkspace.getState();
      toast(`Made “${title}”`, { label: "Undo", run: (say) => trash(made.meta.path, true, say), fits: () => untouched(made) });
      return `Made the page “${title}”.`;
    },
  };
}

function redrawPicture(diagram: string, title: string, { editorInstalled }: RepairContext): RepairPlan {
  const blocked = editorInstalled === false ? "Install the diagram editor first (Settings, Plugins): it draws the picture." : null;
  return {
    will: [`Draw the picture of “${title}” again from the diagram.`],
    leaves: "The diagram itself is not changed; only its picture file is drawn again.",
    undo: "The picture before it stays in history, and Restore in History brings it back.",
    blocked,
    async apply() {
      if (blocked) throw new Error(blocked);
      // A picture drawn once in this window is drawn again only when asked to forget that.
      drawAgainLater(diagram);
      useDiagramHost.getState().redraw(diagram);
      return `Drawing the picture of “${title}” again. It updates in a moment.`;
    },
  };
}

/** What was set aside, to read after a repair. */
const asideAt = (name: string | null) => (name ? ` The damaged one is in “${name}” in the vault’s folder.` : "");

/** Runs a call that makes a history, and has the window look at it again. */
async function renewed(done: string, make: (client: VaultClient) => Promise<string | null>): Promise<string> {
  const { client, toast } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open.");
  const said = `${done}${asideAt(await make(client))}`;
  toast(said);
  void useVaultStatus.getState().refresh();
  void useHealth.getState().refreshActivity();
  return said;
}

const NOTHING_DELETED = "No page changes, and nothing is deleted. The damaged history stays in the vault’s folder under another name.";

function startHistory(backedUp: boolean): RepairPlan {
  return {
    will: ["Set the damaged history aside.", "Start a new one with every page as it is now.", ...(backedUp ? ["Join it with your backup the next time that is reached, so the backup goes on and the versions it holds come back."] : [])],
    leaves: backedUp ? `${NOTHING_DELETED} To have those versions at once, choose “Bring the history back from your backup” instead.` : `${NOTHING_DELETED} Versions from before are not in the new history.`,
    undo: "The history that was set aside can be put back by hand: it is the folder “.git” under its new name.",
    blocked: null,
    apply: () => renewed("History is on again.", (client) => client.startHistoryAgain()),
  };
}

function fetchHistory(from: "backup" | "file"): RepairPlan {
  const where = from === "backup" ? "the backup" : "the backup file";
  return {
    will: [`Read ${where} and bring back every version it holds.`, "Set the damaged history aside.", "Add what changed here since that backup as the next entry."],
    leaves: `${NOTHING_DELETED}${from === "backup" ? " Changes another computer sent since come with Get latest." : ""}`,
    undo: "The history that was set aside can be put back by hand: it is the folder “.git” under its new name.",
    blocked: null,
    ...(from === "file" ? { ask: { label: "Backup file", placeholder: "~/OneDrive/Notes.bundle" } } : {}),
    async apply(typed = "") {
      const file = typed.trim();
      if (from === "file" && !file) throw new Error("Type where the backup file is.");
      return renewed(`History is back from ${where}.`, (client) => client.historyFromBackup(from === "file" ? file : null));
    },
  };
}

/** What was seen in the vault's `.git` folder is taken out of the way, or allowed. */
function answerGit(trusted: boolean, mark: string): RepairPlan {
  return {
    will: trusted ? ["Remember on this computer that this folder may do what it holds now.", "Turn the history on again."] : ["Take those settings and hooks out of the vault’s “.git” folder.", "Turn the history on again."],
    leaves: trusted ? "Nothing in the vault changes. When these settings change, you are asked again." : "No page and no version changes, and nothing is deleted: what is taken out stays beside, with “.before” after its name.",
    undo: trusted ? "Take those settings out of the “.git” folder by hand." : "Give the files with “.before” their old names again.",
    blocked: null,
    async apply() {
      return renewed("History is on again.", async (client) => {
        await (trusted ? client.trustGitFolder(mark) : client.cleanGitFolder(mark));
        return null;
      });
    },
  };
}

function writeSettings(): RepairPlan {
  return {
    will: ["Write the settings in force now to the vault’s settings file."],
    leaves: "What the damaged file held is kept beside it under another name. No page changes.",
    undo: "The file that was set aside can be put back by hand.",
    blocked: null,
    async apply() {
      const { client, toast } = useWorkspace.getState();
      if (!client) throw new Error("No vault is open.");
      await client.writeSettingsAgain();
      const said = "The settings file is written again.";
      toast(said);
      return said;
    },
  };
}

/** What `repair` would do. */
export function planRepair(repair: Repair, context: RepairContext): RepairPlan {
  switch (repair.kind) {
    case "trash-copy":
      return trashCopy(repair.copy, repair.original);
    case "create-page":
      return createPage(repair.title, repair.project);
    case "redraw-picture":
      return redrawPicture(repair.diagram, repair.title, context);
    case "start-history":
      return startHistory(repair.backedUp ?? false);
    case "history-from-backup":
      return fetchHistory("backup");
    case "history-from-file":
      return fetchHistory("file");
    case "clean-git":
      return answerGit(false, repair.mark);
    case "trust-git":
      return answerGit(true, repair.mark);
    case "write-settings":
      return writeSettings();
  }
}
