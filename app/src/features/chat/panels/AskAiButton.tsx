// The page's button for its AI panel, in the page's actions: pressed while the panel is open, and a second press
// closes it. It lives with the page's top bar, so it holds only the panels' list, never their code.

import type { NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { closeAiPanel, openAiPanel, panelKey, usePanels } from "./state";

export function AskAiButton({ note }: { note: Pick<NoteMeta, "path" | "id"> }) {
  const key = panelKey(note);
  const open = usePanels((s) => s.list.some((p) => p.key === key));
  return (
    <button
      type="button"
      aria-label="AI panel"
      title={open ? "Close this page's AI panel" : "Ask AI about this page in a panel beside it"}
      aria-pressed={open}
      onClick={() => (open ? closeAiPanel(key) : void openAiPanel(note))}
      className={`ui-icon-btn ${open ? "bg-line/60 text-ink" : ""}`}
    >
      <Icon name="sparkle" />
    </button>
  );
}
