// Asking for the two small dialogs of AI actions: keeping a question as one,
// and filling in the fields of one before it runs. The dialogs themselves
// (ActionDialogs.tsx) load when one is wanted.

import { create } from "zustand";

import type { AiAction } from "../types";
import { fillFields } from "./fields";

interface Asking {
  action: AiAction;
  done(values: Record<string, string> | null): void;
}

interface Dialogs {
  /** The question to keep as an action. */
  saving: string | null;
  /** The action whose fields are asked for. */
  asking: Asking | null;
}

export const useActionDialogs = create<Dialogs>()(() => ({ saving: null, asking: null }));

/** Opens "Save as action" on a question. */
export const askToSaveAction = (question: string): void => useActionDialogs.setState({ saving: question });
export const closeSaving = (): void => useActionDialogs.setState({ saving: null });

/** What the action says, with its fields filled in by the person first; null when they thought better of it. */
export function fieldsFor(action: AiAction): Promise<string | null> {
  if (!action.fields?.length) return Promise.resolve(action.instruction);
  useActionDialogs.getState().asking?.done(null);
  return new Promise((resolve) => {
    const done = (values: Record<string, string> | null) => {
      useActionDialogs.setState({ asking: null });
      resolve(values && fillFields(action.instruction, values));
    };
    useActionDialogs.setState({ asking: { action, done } });
  });
}
