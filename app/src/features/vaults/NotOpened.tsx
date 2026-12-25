// The vault the app is set to open could not be opened: why, and the two
// things to do about it. The other ways in stay below.

import { useState } from "react";

import { revealInFolder } from "../../lib/api";
import { Button } from "../../ui/Button";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function NotOpened({ path, problem, busy, onAgain }: { path: string; problem: string | null; busy: boolean; onAgain(): void }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <section aria-label="This vault could not be opened" className="mt-6 rounded-xl border border-line bg-warning/10 px-4 py-3">
      <h2 className="text-14 font-semibold">This vault could not be opened</h2>
      <p className="mt-1 break-all font-mono text-12 text-muted">{path}</p>
      {problem && <p className="mt-2 text-13">{problem}</p>}
      <p className="mt-2 text-13 text-muted">No page in it was changed. If the folder is on a drive or in a sync app, check that it is there, then try again.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button tone="primary" disabled={busy} onClick={onAgain}>
          Try again
        </Button>
        <Button onClick={() => void revealInFolder().then(() => setFailed(null), (err: unknown) => setFailed(message(err)))}>Show the folder</Button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-13 text-danger">
          {failed}
        </p>
      )}
    </section>
  );
}
