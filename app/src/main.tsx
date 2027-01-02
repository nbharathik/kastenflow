import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";

// First of all: the example keeps what the window remembers in memory, apart from the person's own.
import "./lib/example-storage";
// Then: an earlier preview's samples go before anything reads storage.
import "./features/workspace/preview/fresh-start";
import { usePrefs } from "./features/workspace/prefs";
import { keepWindow } from "./features/workspace/earlier";
import { useWorkspace } from "./features/workspace/store";
import { forgetTabs } from "./features/workspace/vault-window";
import { watchContrast } from "./features/workspace/easy-read";
import { applyMotion, watchHidden, watchSystemMotion } from "./lib/motion";
import { watchBarWidth } from "./lib/bar-width";
import { startZoom } from "./lib/zoom";
import { watchWake } from "./lib/wake";
import { applyAccent, applyTheme, printInLight, watchSystemTheme } from "./features/workspace/theme";
import { ownPlace } from "./features/workspace/own-window";
import { activeTab } from "./features/workspace/tabs";
import "./features/widgets/slide/setup";
import { AppShell } from "./shell/AppShell";
import { drawFrame } from "./shell/frame/WindowButtons";
import { codeOf } from "./shell/lazy-views";
import { watchProblems } from "./shell/problems";
import { ViewBoundary } from "./ui/ViewBoundary";
import "./styles.css";
// The page palette (option, tag and text colours) every view uses.
import "./features/pages/editor/styles/tokens.css";

// Before the first paint, so a dark window never flashes white.
applyTheme(usePrefs.getState().theme);
applyAccent(usePrefs.getState().accent);
watchSystemTheme(() => usePrefs.getState().theme);
printInLight();
applyMotion(usePrefs.getState().motion);
watchSystemMotion(() => usePrefs.getState().motion);
watchContrast(() => usePrefs.getState());
// The room a scroll bar takes here, for the styles.
watchBarWidth();
// Animations rest while the window is hidden.
watchHidden();
// A sleep or a clock change tells the polls and the day to look again.
watchWake();
// The level of this display (the last one shown, until the display is known); the presenter's window has no zoom of its own.
if (!new URLSearchParams(location.search).has("presenter")) startZoom();

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing #root");

// A failure anywhere is said and survived, never a blank window.
watchProblems();

// Slow handlers and long tasks in the console, in dev builds only: the branch is gone from release builds.
if (import.meta.env.DEV) void import("./lib/interaction-timing").then((m) => m.watchInteractions());
// The benchmark harness (window.__kastenBench): dev builds and builds made with --mode bench only.
if (import.meta.env.DEV || import.meta.env.VITE_KASTEN_BENCH === "1") void import("./dev/bench").then((m) => m.installBench());

/** Forgets the saved tabs and recent pages, never notes, and starts again:
 * the way out if a saved layout keeps the window from drawing. */
function resetLayout(): void {
  keepWindow(useWorkspace.getState().layout, useWorkspace.getState().notes);
  forgetTabs();
  location.reload();
}

// In the browser preview the presenter's window is this page with `?presenter=…`: it draws the speaker's view of a talk, not the app.
// The desktop app's presenter window has a page of its own (presenter.html) and loads none of the app.
const presenter = new URLSearchParams(location.search).get("presenter");
// A page, whiteboard or deck in a window of its own: `?window=…`.
const alone = ownPlace();
// The app's window (a page's own and the presenter's have the system's bar).
if (!presenter && !alone) drawFrame();
// The views in sight load while the vault opens, so that they are there with it. One that fails is asked for again as it is drawn, which says so.
if (!presenter && !alone) for (const pane of useWorkspace.getState().layout.panes) void codeOf(activeTab(pane).place)?.load().catch(() => {});
const PageWindow = lazy(() => import("./shell/PageWindow").then((m) => ({ default: m.PageWindow })));
const PresenterApp = lazy(() => import("./features/slides/PresenterApp"));

if (import.meta.env.DEV && new URLSearchParams(location.search).has("design")) {
  // The design-system page (tokens and kit on one page): dev server only, so no production build holds it.
  if (new URLSearchParams(location.search).get("design") === "animations") void import("./dev/design/animations/AnimationsPage").then(({ AnimationsPage }) => createRoot(root).render(<AnimationsPage />));
  else if (new URLSearchParams(location.search).get("design") === "smart") void import("./dev/design/smart/SmartDesignPage").then(({ SmartDesignPage }) => createRoot(root).render(<SmartDesignPage />));
  else if (new URLSearchParams(location.search).get("design") === "gallery") void import("./dev/design/gallery/GalleryPage").then(({ GalleryPage }) => createRoot(root).render(<GalleryPage />));
  else void import("./dev/design/DesignPage").then(({ DesignPage }) => createRoot(root).render(<DesignPage />));
} else {
  createRoot(root).render(
    presenter ? (
      <Suspense fallback={null}>
        <PresenterApp name={presenter} />
      </Suspense>
    ) : (
      <StrictMode>
        <ViewBoundary place="app" reset={{ label: "Reset the layout", run: resetLayout }}>
          {alone ? (
            <Suspense fallback={null}>
              <PageWindow place={alone} />
            </Suspense>
          ) : (
            <AppShell />
          )}
        </ViewBoundary>
      </StrictMode>
    ),
  );
}
