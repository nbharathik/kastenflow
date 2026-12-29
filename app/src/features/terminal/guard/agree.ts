// Asks whether agents may work in this vault, before the first one starts. The
// dialog and what it draws load only then.

import { createElement } from "react";

import { said } from "../../../lib/said";
import { terminalBackend } from "../backend";

/** The question that is open: asked twice at once, it is one. */
let asking: Promise<boolean> | null = null;

/** Whether agents may work here: a yes given earlier holds, else the person is asked. */
export function openAgree(): Promise<boolean> {
  asking ??= ask().finally(() => (asking = null));
  return asking;
}

async function ask(): Promise<boolean> {
  try {
    if ((await terminalBackend().info()).agreed) return true;
    const [{ createRoot }, { AgreeDialog }] = await Promise.all([import("react-dom/client"), import("./AgreeDialog")]);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    return await new Promise<boolean>((done) => {
      const onAnswer = (yes: boolean) => {
        done(yes);
        // After the event that answered: its click finishes first.
        setTimeout(() => {
          root.unmount();
          host.remove();
        }, 0);
      };
      root.render(createElement(AgreeDialog, { onAnswer }));
    });
  } catch (err) {
    said("Could not ask about agents")(err);
    return false;
  }
}
