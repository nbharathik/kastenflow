// The dialogs for putting a vault right, one at a time (state.ts).

// The comparisons are drawn as the Review view draws them.
import "../review/review.css";

import { AwayChanges } from "./AwayChanges";
import { KeepOne } from "./KeepOne";
import { MovedVault } from "./MovedVault";
import { useRescue } from "./state";

export function RescueOverlays() {
  const asking = useRescue((s) => s.asking);
  const close = useRescue((s) => s.close);
  switch (asking?.kind) {
    case "copy":
      return <KeepOne copy={asking.copy} onClose={close} />;
    case "away":
      return <AwayChanges away={asking.away} onClose={close} />;
    case "moved":
      return <MovedVault moved={asking.moved} onClose={close} />;
    default:
      return null;
  }
}
