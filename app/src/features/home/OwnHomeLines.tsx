// What Home says besides its parts, on the page that is Home (own-home.ts):
// under its title the weekly review's reminder and a new vault's first steps;
// at its end what is pinned to Home, what agents changed today, and the way to
// a backup while there is none. Each comes only while it has something to say,
// and where no part on the page says it.

import "../dashboard/dashboard.css";
import "./home.css";
import "./cards.css";

import { useSyncExternalStore } from "react";

import { BackupCard } from "../backup/told-up-front";
import { ReviewBanner } from "../review-screens/ReviewBanner";
import { StartHere } from "../start-here/StartHere";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { AgentStrip } from "./AgentStrip";
import { HomeSectionView } from "./HomeSections";
import { partsIn, type HomePartId } from "./parts";

export function OwnHomeTop() {
  return (
    <div className="kasten-page-column kasten-home kasten-home-top">
      <ReviewBanner />
      <StartHere />
    </div>
  );
}

/** `body` is the text of the page. */
export function OwnHomeFoot({ body }: { body: BodyStore }) {
  const has = (part: HomePartId) => partsIn(body.get()).has(part);
  const pinned = useSyncExternalStore(body.subscribe, () => has("pinned"));
  const agents = useSyncExternalStore(body.subscribe, () => has("agents"));
  return (
    <div className="kasten-home kasten-home-column">
      {!pinned && (
        <div className="kasten-home-cell" data-section="pinned">
          <HomeSectionView id="pinned" />
        </div>
      )}
      {!agents && <AgentStrip />}
      <BackupCard />
    </div>
  );
}
