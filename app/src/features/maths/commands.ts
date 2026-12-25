// The person's own maths commands, from the vault to every formula in the window. They are read when the first formula is drawn (or
// the first deck opens), and again when the file changes or another vault opens. Until they are here, and when they cannot be read,
// formulas are drawn without them.

import { setMathCommands } from "@kasten-slides/animation/maths";
import { create } from "zustand";

import type { VaultClient } from "../../lib/vault/types";
import { useRevision } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";

/** Whether the dialog with the commands is open. */
export const useMathsDialog = create<{ open: boolean }>()(() => ({ open: false }));
export const openMathsDialog = (): void => useMathsDialog.setState({ open: true });

let watching = false;
let asked: VaultClient | null = null;
/** The reading under way, or the last one. */
let reading: Promise<void> = Promise.resolve();

/** What was read, unless another vault was opened meanwhile. */
function take(client: VaultClient, text: string): void {
  if (client === asked) setMathCommands(text);
}

function load(client: VaultClient | null): void {
  asked = client;
  if (!client?.mathMacros) return setMathCommands("");
  reading = client.mathMacros().then(
    ({ text }) => take(client, text),
    () => take(client, ""),
  );
}

/** Reads the commands if nothing has yet, and keeps them as the file is. The answer comes when they are here, for a picture that is taken once. */
export function ensureMathCommands(): Promise<void> {
  if (watching) return reading;
  watching = true;
  useWorkspace.subscribe((now, was) => now.client !== was.client && load(now.client));
  useRevision.subscribe((now, was) => {
    if (now.revision.references !== was.revision.references && now.revision.epoch === was.revision.epoch) load(useWorkspace.getState().client);
  });
  load(useWorkspace.getState().client);
  return reading;
}
