// A wish no block can grant: it needs a small program. Smart pages are where
// those live, so the wish goes there, by the way that makes any smart page:
// a chat whose changes wait to be looked at, and code that runs only in its
// sealed frame once "Allow to run" is pressed.

import { Button } from "../../../ui/Button";
import { runInChat } from "../../chat/run-action";
import { projectOfPath, useSmartAvailable } from "../../smart/availability";
import { openSettingsAt } from "../../workspace/views/settings/jump";

interface Props {
  /** The model's reason, if it gave one. */
  why: string;
  wish: string;
  page: { path: string | null; title: string };
  onDone(): void;
}

export function NeedsCode({ why, wish, page, onDone }: Props) {
  const on = useSmartAvailable(page.path ? projectOfPath(page.path) : null);
  const make = () => {
    onDone();
    void runInChat("make-smart-page", page.path ? [{ kind: "note", label: page.title, ref: [page.path] }] : [], `Make a smart page that does this: ${wish}`, { said: true });
  };
  return (
    <div className="kasten-ask-row">
      <p className="is-wide">
        This needs a small program.{why && <span className="kasten-ask-quiet"> {why.charAt(0).toUpperCase() + why.slice(1)}</span>}
        {!on && <span className="kasten-ask-quiet"> Smart pages can do that, and are off.</span>}
      </p>
      {on ? (
        <Button size="sm" onClick={make}>
          Make a smart page
        </Button>
      ) : (
        <Button size="sm" onClick={() => openSettingsAt({ group: "plugins", row: "plugins.list" })}>
          Open Plugins
        </Button>
      )}
    </div>
  );
}
