// Step 5: what the backup does, in a few plain lines, with a link to the guide.

import { appInfo, openUrl } from "../../../lib/api";
import { Button } from "../../../ui/Button";
import { useBackupWizard, type Where } from "./state";

const FILES = ["A new backup file is written once a day, and the newest seven are kept."];
const REPOSITORY = [
  "It is sent about 30 seconds after you pause, and at least once an hour. Offline, it waits until you are back.",
  "Changes from your other computers come in by themselves. Where both changed the same lines, both versions are kept and you choose.",
  "On another computer: choose “Restore from a backup” when you start KastenFlow, and sign in the same way.",
];

const points = (where: Where | null): string[] => [
  "Every change is saved on this computer the moment you make it.",
  ...(where === "folder" ? FILES : where === "both" ? [...REPOSITORY, ...FILES] : REPOSITORY),
  "History is kept forever, so an old version can always be brought back. Deleted pages go to the trash first.",
  "Not in the backup: saved chats and the app's settings.",
];

/** The guide's page on backups, found from where this build's releases are listed. */
async function openGuide(): Promise<void> {
  const releases = (await appInfo().catch(() => null))?.releases;
  const base = releases?.replace(/\/releases\/?$/, "");
  if (base) await openUrl(`${base}/blob/main/docs/guide.md#back-up-to-github`);
}

export function HowItWorks({ onDone }: { onDone: () => void }) {
  const where = useBackupWizard((s) => s.where);
  return (
    <>
      <ul className="kasten-wiz-points">
        {points(where).map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <footer className="kasten-wiz-foot">
        <Button tone="quiet" onClick={() => void openGuide()}>
          Read the guide
        </Button>
        <Button tone="primary" onClick={onDone}>
          Done
        </Button>
      </footer>
    </>
  );
}
