// Where a vault day shows its "Today in projects" strip: only for a day of the
// vault's own journal (`journal/<year>/<date>.md`), whose chunk loads then.


import { lazyNow } from "../../../lib/lazy-now";
import { vaultDayOf } from "./entry";

const Strip = lazyNow(() => import("./TodayInProjects").then((m) => m.default));

export function TodayStrip({ path }: { path: string }) {
  const day = vaultDayOf(path);
  if (!day) return null;
  return (
    <Strip day={day} />
  );
}
