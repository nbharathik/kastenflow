// Taking something off the web: its folder goes from the site, then its line
// from the list. The question before it is asked in TakeBack.tsx.

import { useWorkspace } from "../workspace/store";
import { publishApi, troubleOf } from "./api";
import { usePublish } from "./request";
import type { PublishedItem } from "./types";

/** Answers whether it worked; a failure is said, with a way to try again. */
export async function takeBack(item: Pick<PublishedItem, "id" | "title">): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  try {
    await (await publishApi()).takeBack(item.id);
  } catch (err) {
    toast(`Could not take back “${item.title}”: ${troubleOf(err).message}`, { failed: true, again: () => takeBack(item) });
    return false;
  }
  // The page is off the web whatever this answers; the list is read again when it is opened.
  await usePublish.getState().load().catch(() => {});
  toast(`Took “${item.title}” off the web. The link stops working in a few minutes`);
  return true;
}
