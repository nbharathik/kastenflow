// The page editor's code loads on demand, so the shell paints first. Once
// loaded (the shell preloads it while idle), pages render it directly.

import type { ComponentProps } from "react";

import { lazyNow } from "../../../lib/lazy-now";
import { Wait } from "../../../ui/Wait";

const Page = lazyNow(() => import("./NotePage").then((m) => m.NotePage));

/** Loads the page editor's code once. */
export const loadNotePage = Page.load;

/** Whether that code is here: a page can be drawn at once. */
export const notePageLoaded = Page.ready;

export function LazyNotePage(props: ComponentProps<typeof Page>) {
  return <Page waiting={<Wait view label="Opening the page" />} {...props} />;
}
