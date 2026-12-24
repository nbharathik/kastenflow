import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { openSettingsAt } from "../workspace/views/settings/jump";

/** The editor was waited for and is silent: what that means for the diagram, and a way to start it again. `started`: it began, but never showed the diagram. */
export function SilentNotice({ started, onAgain }: { started: boolean; onAgain(): void }) {
  return (
    <section role="alert" className="m-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
      <Icon name="alert" className="size-5 shrink-0 text-muted" />
      <div className="min-w-[240px] flex-1">
        <div className="text-14 font-medium">{started ? "The editor has not shown this diagram" : "The diagram editor does not answer"}</div>
        <p className="mt-0.5 text-13 text-muted">The diagram is as it was. If trying again does not help, remove the editor in the settings and install it again.</p>
      </div>
      <Button size="sm" onClick={onAgain}>
        Try again
      </Button>
      <Button tone="quiet" size="sm" icon="settings" title="Open Settings, Diagrams" onClick={() => openSettingsAt({ group: "diagrams", row: "diagrams.editor" }, "tab")}>
        Diagram settings
      </Button>
    </section>
  );
}
