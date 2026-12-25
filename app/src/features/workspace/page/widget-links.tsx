// What a page's editor knows about widgets, for its ```widget blocks: drawing
// one live inside the page, and the box that asks a model for a new one. The
// code of both loads when the first is shown.

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { ViewBoundary } from "../../../ui/ViewBoundary";
import { liveBlocks } from "../../widgets/ask/live-blocks";
import type { LinkProvider, WidgetSpec } from "../../pages/editor/links";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";

type WidgetLinks = Required<Pick<LinkProvider, "mountWidget" | "canAskForBlock" | "mountAskBlock">>;

const PageWidget = lazy(() => import("../../widgets/page/PageWidget").then((m) => ({ default: m.PageWidget })));
const NewBlock = lazy(() => import("../../widgets/page/NewBlock").then((m) => ({ default: m.NewBlock })));

/** `page` gives the path of the page the editor is showing. */
export function widgetLinks(page: () => string | null): WidgetLinks {
  const title = () => {
    const note = noteAt(useWorkspace.getState().notes, page() ?? "");
    return note ? titleOf(note) : "";
  };
  return {
    mountWidget: (host, first) => {
      const root = createRoot(host);
      const show = (spec: WidgetSpec) =>
        root.render(
          <ViewBoundary place={spec.source}>
            {/* Its lines until its code is there, so that nothing is ever missing from the page. */}
            <Suspense fallback={<div className="kasten-widget-coming" aria-hidden="true" />}>
              <PageWidget spec={spec} path={spec.path ?? page()} title={title()} />
            </Suspense>
          </ViewBoundary>,
        );
      show(first);
      return { show, unmount: () => root.unmount() };
    },
    canAskForBlock: () => liveBlocks(),
    mountAskBlock: (host, spec) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place="ask">
          <Suspense fallback={null}>
            <NewBlock spec={spec} path={page()} title={title()} />
          </Suspense>
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
  };
}
