// Settings → Advanced: what is seldom needed. How much stays in memory for
// speed, and what to look at or copy when something does not work.

import { ConnectionReport } from "./ConnectionReport";
import { KeepTabsRow } from "./OpeningSettings";
import { Group } from "./parts";
import { CopySettingsRow } from "./VaultSettings";

export function AdvancedSettings() {
  return (
    <>
      <Group title="Speed and memory" sub>
        <KeepTabsRow />
      </Group>
      <Group title="When something does not work" sub>
        <ConnectionReport />
        <CopySettingsRow />
      </Group>
    </>
  );
}
