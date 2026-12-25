// Where a vault day shows its "Today in projects" strip: only for a day of the
// vault's own journal (`journal/<year>/<date>.md`), whose chunk loads then.


import { lazyNow } from "../../../lib/lazy-now";
import { draftSpec } from "../../workspace/drafts";
import { vaultDayOf } from "./entry";

const Strip = lazyNow(() => import("./TodayInProjects").then((m) => m.default));

export function TodayStrip({ path }: { path: string }) {
  // A day nobody wrote in yet has no path of its own.
  const day = vaultDayOf(path) ?? draftSpec(path)?.day;
  if (!day) return null;
  return (
    <Strip day={day} />
  );
}
