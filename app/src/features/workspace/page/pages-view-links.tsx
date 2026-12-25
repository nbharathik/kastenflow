// Draws a view of picked pages inside the page it stands in. What draws it
// loads with the first page that has one.

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { Wait } from "../../../ui/Wait";
import { ViewBoundary } from "../../../ui/ViewBoundary";
import type { LinkProvider } from "../../pages/editor/links";

const PagesView = lazy(() => import("../../pages-view/PagesView").then((m) => ({ default: m.PagesView })));

/** `page` says where the page the editor shows is now. */
export function pagesViewLinks(page: () => string): Required<Pick<LinkProvider, "mountPagesView">> {
  return {
    mountPagesView: (host, api) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place="a view of pages">
          <Suspense fallback={<Wait label="Loading the pages" />}>
            <PagesView api={api} page={page} />
          </Suspense>
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
  };
}
