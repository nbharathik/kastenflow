// What a page's editor knows about smart pages, for `![[Conference tracker]]`
// and `![[Conference tracker#deadlines]]` embeds: drawing the live view of the
// page inside this one. The block loads when it first scrolls into view; this
// page's path says which page it sits in, so at most four blocks run at once
// in one page. Also what "/smart" offers: the starters, the smart pages there
// are, making one beside this page, and the gallery. All of that loads when
// the menu is first opened.

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { ViewBoundary } from "../../../ui/ViewBoundary";
import { Wait } from "../../../ui/Wait";
import type { LinkProvider, SmartPageLink, SmartStarter } from "../../pages/editor/links";
import { projectOfPath } from "../../smart/availability";
import { smartGate } from "../../smart/gallery/turn-on";

type SmartLinks = Required<Pick<LinkProvider, "mountSmart" | "smartOff" | "smartStarters" | "smartPages" | "createSmart" | "blockGallery" | "askSmart">>;

const menu = () => import("../../smart/gallery/page-menu");

/** What was read is shown at once the next time, and read again when it is older than this. */
const FRESH_MS = 5_000;

/** A list read when it is asked for: what is known now, and `then` once there is more. */
function reading<T>(read: () => Promise<T[]>): (then: () => void) => readonly T[] {
  let known: T[] = [];
  let since = -Infinity;
  return (then) => {
    if (performance.now() - since > FRESH_MS) {
      since = performance.now();
      void read().then(
        (list) => {
          known = list;
          then();
        },
        () => {
          // The menu has its other rows; the list is asked for again the next time.
          since = -Infinity;
        },
      );
    }
    return known;
  };
}

/** The block's code loads when the first smart page is shown. */
const LazySmartBlock = lazy(() => import("../../smart/SmartBlock").then((m) => ({ default: m.SmartBlock })));

/** `page` gives the path of the page the editor is showing. */
export function smartLinks(page: () => string): SmartLinks {
  const project = () => projectOfPath(page());
  return {
    smartOff: () => smartGate(project()),
    smartStarters: reading<SmartStarter>(async () => (await menu()).menuStarters()),
    smartPages: reading<SmartPageLink>(async () => (await menu()).menuPages(page())),
    createSmart: async (starter) => (await import("../../smart/gallery/in-place")).makeSmartBeside(page(), starter),
    blockGallery: (spot, closed) => void import("../../smart/gallery/open").then((m) => m.openGallery({ target: { ...spot, project: project(), page: page() }, onClose: closed })),
    askSmart: () => void menu().then((m) => m.askForSmart(page())),
    mountSmart: (host, spec) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place={spec.path}>
          <Suspense fallback={<Wait className="py-6 text-center" label="Opening the smart page" />}>
            <LazySmartBlock pagePath={spec.path} pageId={spec.id} title={spec.title} view={spec.view} scope={page()} />
          </Suspense>
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
  };
}
