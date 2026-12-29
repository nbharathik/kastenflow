// Settings, how safe the backup is: when it was last tried, and a button to
// try it now. It is restored into a folder of its own, compared, and deleted.

import { useEffect, useState } from "react";

import { useHealth } from "../health/health-store";
import { useWorkspace } from "../workspace/store";
import { tryBackup } from "./api";
import { Row } from "../workspace/views/settings/parts";
import { BUTTON, message } from "./parts";
import { triedWords } from "./trial";

export function TrialRow() {
  const last = useHealth((s) => s.health?.trial) ?? null;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!useHealth.getState().health) void useHealth.getState().refresh();
  }, []);

  const run = async () => {
    setBusy(true);
    const { toast } = useWorkspace.getState();
    try {
      toast(triedWords(await tryBackup()));
    } catch (err) {
      toast(`The backup could not be tried. ${message(err)}`);
    }
    await useHealth.getState().refresh();
    setBusy(false);
  };

  const said = last ? triedWords(last) : "Not tried yet.";
  return (
    <Row id="backup.trial" detail={last?.problems.length ? `${said} ${last.problems[0]}.` : said}>
      <button type="button" className={BUTTON} disabled={busy} onClick={() => void run()}>
        {busy ? "Trying…" : "Try it now"}
      </button>
    </Row>
  );
}
