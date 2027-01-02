import "./smart.css";

import { useCallback, useEffect, useRef, useState } from "react";

import { inTauri } from "../../lib/api";
import { useFrameFocus } from "../../lib/frame-focus";
import { Button } from "../../ui/Button";
import { useWorkspace } from "../workspace/store";
import { tauriSmartBackend, type SmartBackend } from "./backend";
import { AllowRun } from "./AllowRun";
import { BlockTools } from "./BlockTools";
import { heightKey, heightOf, keepHeight } from "./frame-heights";
import { claim, FULL_LINE, release, type Runner } from "./live-frames";
import { useSmartRunning } from "./run-switch";
import { DEFAULT_HEIGHT_PX, SmartFrame } from "./SmartFrame";
import { SmartLoading, SmartState } from "./SmartState";
import { SmartOffLine } from "./SmartTabs";
import { entryOfView, usePageInfo } from "./use-page-info";
import { useSettings } from "./use-settings";
import { setSmartSide, type SmartSide } from "./use-smart-side";
import { useTrust } from "./use-trust";
import { useVaultQuiet } from "./vault-changes";
import { NEEDS_APP_LINE, NO_VIEW_LINE, UNFINISHED_LINE } from "./words";

export interface SmartBlockProps {
  /** The smart page's path and id. */
  pagePath: string;
  pageId: string;
  title: string;
  /** The named view (`![[Page#deadlines]]`); the page is told. */
  view?: string;
  /** The page this block sits in: at most four blocks run at once in one page. */
  scope: string;
  backend?: SmartBackend;
}

type Place = "waiting-to-be-seen" | "live" | "waiting";

/**
 * A smart page shown as a block inside another page (`![[Conference tracker]]`):
 * the live view, as tall as it asks (never over 1,200 px). It loads when it is
 * scrolled into view, at most four run at once in a page (the rest wait behind
 * "Click to run"), and it waits for a person's "Allow to run" when an agent
 * made it. The Markdown holds only the link, never HTML or scripts.
 *
 * At rest it is the page's own content and nothing around it; a click into it
 * brings its tools. While it loads
 * it keeps the height it had when it was last seen.
 */
export function SmartBlock({ pagePath, pageId, title, view = "", scope, backend }: SmartBlockProps) {
  const asked = backend ?? tauriSmartBackend;
  const desktop = backend !== undefined || inTauri();
  const box = useRef<HTMLDivElement>(null);
  const inside = useFrameFocus(box);
  const [seen, setSeen] = useState(false);
  const [place, setPlace] = useState<Place>("waiting-to-be-seen");
  const [full, setFull] = useState(false);
  const [reload, setReload] = useState(0);
  const run = useSmartRunning(asked, desktop, pagePath);
  // Its code, its settings and whether it may run are looked at again when the vault has changed.
  const round = useVaultQuiet(desktop && seen);
  const trust = useTrust(pagePath, asked, desktop, round);
  const { info, failed } = usePageInfo(pagePath, asked, desktop, round + reload);
  const settings = useSettings(pagePath, info?.settings, asked);
  const key = heightKey(pageId || pagePath, view);
  const onHeight = useCallback((px: number) => keepHeight(key, px), [key]);

  // One runner for the block's life, so a place is its own.
  const runner = useRef<Runner>({ onScreen: false, evict: () => {} });
  runner.current.evict = () => setPlace("waiting");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      runner.current.onScreen = true;
      setSeen(true);
      return;
    }
    const watch = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      runner.current.onScreen = last.isIntersecting;
      if (last.isIntersecting) setSeen(true);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const ready = desktop && run.known && run.on && trust.trust !== null && !trust.trust.needsAllow && !trust.trust.unfinished && info !== null && info.ready;

  // A place is taken when the block is first in view and may run; it is given back when it may not, or goes away.
  useEffect(() => {
    if (ready && seen && place === "waiting-to-be-seen") setPlace(claim(scope, runner.current) ? "live" : "waiting");
    if (!ready && place === "live") {
      release(scope, runner.current);
      setPlace("waiting-to-be-seen");
    }
  }, [ready, seen, place, scope]);
  useEffect(() => {
    const mine = runner.current;
    return () => {
      release(scope, mine);
      // A tab kept ready out of sight cleans up its effects but keeps its state: shown again, the block asks for a place again.
      setPlace((was) => (was === "live" ? "waiting-to-be-seen" : was));
    };
  }, [scope]);

  const clickToRun = useCallback(() => {
    if (claim(scope, runner.current, true)) {
      setFull(false);
      setPlace("live");
    } else {
      setFull(true);
    }
  }, [scope]);

  const open = (side: SmartSide) => {
    setSmartSide(pageId || pagePath, side);
    useWorkspace.getState().openPath(pagePath);
  };
  const fix = () => void import("./chat").then((m) => m.fixErrors(pagePath, title));
  const improve = () => void import("./chat").then((m) => m.improveLayout(pagePath, title));
  const code = { label: "Edit code", run: () => open("code") };

  const body = () => {
    if (!desktop) return <SmartState compact line={NEEDS_APP_LINE} />;
    if (run.known && !run.on) return <SmartOffLine backend={asked} page={pagePath} />;
    if (failed && info === null) return <SmartState compact alert line={`“${title}” could not be opened as a smart page.`} actions={[{ label: "Try again", main: true, run: () => setReload((n) => n + 1) }, { label: "Show its notes", run: () => open("notes") }]} />;
    const kept = heightOf(key);
    // Nothing is known of its height yet, or whether it will show at all: no room is taken for it.
    if (!run.known || trust.trust === null || info === null) return <SmartLoading height={kept} />;
    if (trust.trust.needsAllow) {
      const { madeBy, unknownMaker, elsewhere, vaultBlocked, changed } = trust.trust;
      return <AllowRun compact madeBy={madeBy ?? "an agent"} unknownMaker={unknownMaker} elsewhere={elsewhere} vaultBlocked={vaultBlocked} changed={changed} onAllow={() => void trust.allow()} onCode={() => open("code")} onChanges={() => open("history")} busy={trust.busy} problem={trust.problem} />;
    }
    if (trust.trust.unfinished) {
      return <SmartState compact label="This page is held back" line={`${UNFINISHED_LINE}.`} actions={[{ label: "Try again", main: true, disabled: trust.busy, run: () => void trust.runAgain() }, code]} problem={trust.problem} />;
    }
    if (!info.ready) return <SmartState compact line={NO_VIEW_LINE} actions={[{ label: "Open", run: () => open("smart") }]} />;
    const height = kept ?? info.height ?? DEFAULT_HEIGHT_PX;
    if (place === "live") {
      const named = view ? entryOfView(info, view) : null;
      return (
        <SmartFrame
          pagePath={pagePath}
          pageId={pageId}
          title={title}
          backend={asked}
          {...(named?.name ? { view: named.name } : {})}
          {...(named?.entry ? { entry: named.entry } : {})}
          height={height}
          {...(info.maxHeight ? { maxHeight: info.maxHeight } : {})}
          {...(settings.values ? { settings: settings.values } : {})}
          reloadKey={`${info.webImages ? "web" : "no-web"}:${trust.trust.code ?? ""}:${reload}`}
          onHeight={onHeight}
          onEditCode={code.run}
          onFix={fix}
        />
      );
    }
    if (place === "waiting") {
      return (
        <div className="kasten-smart-state kasten-smart-paused" data-compact="true">
          <Button size="sm" onClick={clickToRun}>
            Click to run
          </Button>
          <span>{title}</span>
          {full && (
            <span role="status" className="kasten-smart-full">
              {FULL_LINE}
            </span>
          )}
        </div>
      );
    }
    return <SmartLoading height={height} />;
  };

  return (
    <div ref={box} className="kasten-smart-block" tabIndex={-1} data-place={place} data-inside={inside || undefined}>
      {desktop && <BlockTools title={title} settings={settings} running={place === "live"} onReload={() => setReload((n) => n + 1)} onOpen={open} onImprove={improve} onFix={fix} />}
      {body()}
    </div>
  );
}
