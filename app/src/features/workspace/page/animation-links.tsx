// What a page's editor needs for an animation on a line of its own: drawing the living picture inside the page, with its small bar.

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { ViewBoundary } from "../../../ui/ViewBoundary";
import type { LinkProvider } from "../../pages/editor/links";

type AnimationLinks = Required<Pick<LinkProvider, "mountAnimation">>;

/** The player's code loads when the first animation is shown. */
const LazyAnimation = lazy(() => import("../../animations/AnimationInPage").then((m) => ({ default: m.AnimationInPage })));

export function animationLinks(): AnimationLinks {
  return {
    mountAnimation: (host, path, how = {}) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place={path}>
          {/* The still stands there meanwhile. */}
          <Suspense fallback={null}>
            <LazyAnimation path={path} how={how} />
          </Suspense>
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
  };
}
