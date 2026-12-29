import { givenName } from "./given";
import { keepVersion } from "./keep-acts";
import { NameDialog } from "./NameDialog";

/** "Keep this version…": what the deck as it is now is called, the talk it was given for as a rule. */
export function KeepVersionDialog({ path, onClose }: { path: string; onClose(): void }) {
  return (
    <NameDialog title="Keep this version" name={givenName()} act="Keep" onName={(name) => keepVersion(path, name)} onClose={onClose}>
      <p>You can look at it, bring it back or make a deck from it later, however much this deck changes.</p>
    </NameDialog>
  );
}
