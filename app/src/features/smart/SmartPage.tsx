import "./smart.css";
import "./author/print.css";

import { useCallback, useEffect, useMemo, useState } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { inTauri } from "../../lib/api";
import type { MenuEntry } from "../../shell/menu-types";
import { usePaneBars } from "../../shell/pane-bar";
import { Icon } from "../../ui/Icon";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { useTabId } from "../workspace/pane-context";
import { tauriSmartBackend, type SmartBackend } from "./backend";
import { AllowRun } from "./AllowRun";
import type { AuthorBackend } from "./author/backend";
import { HistoryTab } from "./HistoryTab";
import { SettingsButton } from "./SettingsPanel";
import { SmartFrame } from "./SmartFrame";
import { SmartLoading, SmartState } from "./SmartState";
import { SmartTabs } from "./SmartTabs";
import { usePageInfo } from "./use-page-info";
import { useSettings } from "./use-settings";
import type { SmartSide } from "./use-smart-side";
import { useTrust } from "./use-trust";
import { useVaultQuiet } from "./vault-changes";
import { failureWords, NEEDS_APP_LINE, NO_VIEW_LINE, PICTURES_WARNING, UNFINISHED_LINE, UNFINISHED_NOTE } from "./words";

/** The code editor loads when "Edit code" is first used. */
const AuthorPane = lazyNow(() => import("./author/AuthorPane").then((m) => m.AuthorPane));

interface Props {
  pagePath: string;
  pageId: string;
  title: string;
  /** "smart" (the page's view) or "history" (its code's versions); "notes" is the Markdown page, which the page view draws itself. */
  side: SmartSide;
  onSide(side: SmartSide): void;
  backend?: SmartBackend;
  /** How the code editor asks the app; the desktop app's own unless a test gives another. */
  author?: AuthorBackend;
}

/**
 * A smart page opened on its own: it fills the pane, and the pane's one row
 * switches between its smart view, its notes and the history of its code. The
 * notes side is the ordinary page, drawn by the page view around this one.
 */
export function SmartPage({ pagePath, pageId, title, side, onSide, backend, author }: Props) {
  const asked = backend ?? tauriSmartBackend;
  const desktop = backend !== undefined || inTauri();
  const [reload, setReload] = useState(0);
  // Its code, its settings and whether it may run are looked at again when the vault has changed.
  const round = useVaultQuiet(desktop);
  const trust = useTrust(pagePath, asked, desktop, round + reload);
  const { info, failed, patch } = usePageInfo(pagePath, asked, desktop, round + reload);
  const settings = useSettings(pagePath, info?.settings, asked);
  const [problem, setProblem] = useState<string | null>(null);
  const again = useCallback(() => setReload((n) => n + 1), []);

  // No title stands in the page itself, so the row names it, as it does for a page whose title is out of sight.
  const tab = useTabId();
  useEffect(() => {
    if (!tab) return;
    const { setTitleAway } = usePaneBars.getState();
    setTitleAway(tab, true);
    return () => setTitleAway(tab, false);
  }, [tab]);

  const fix = useCallback(() => void import("./chat").then((m) => m.fixErrors(pagePath, title)), [pagePath, title]);
  const more = useMemo<MenuEntry[]>(
    () =>
      desktop && side === "smart"
        ? [
            { label: "Improve its layout with AI", command: "smart-improve", icon: <Icon name="layout" className="size-4" />, onSelect: () => void import("./chat").then((m) => m.improveLayout(pagePath, title)) },
            { label: "Fix its errors with AI", command: "smart-fix-errors", icon: <Icon name="wand" className="size-4" />, onSelect: fix },
          ]
        : [],
    [desktop, side, pagePath, title, fix],
  );
  const code = { label: "Edit code", run: () => onSide("code") };
  const notes = { label: "Show its notes", run: () => onSide("notes") };

  const smart = () => {
    if (!desktop) return <SmartState line={NEEDS_APP_LINE} />;
    if (failed && info === null) return <SmartState alert line={`“${title}” could not be opened as a smart page.`} note="Its notes and its files are unchanged." actions={[{ label: "Try again", main: true, run: again }, notes]} />;
    if (trust.trust === null || info === null) return <SmartLoading />;
    if (trust.trust.needsAllow) {
      const { madeBy, unknownMaker, writtenOutside, elsewhere, vaultBlocked, changed } = trust.trust;
      return <AllowRun madeBy={madeBy ?? "an agent"} unknownMaker={unknownMaker} writtenOutside={writtenOutside} elsewhere={elsewhere} vaultBlocked={vaultBlocked} changed={changed} onAllow={() => void trust.allow()} onCode={code.run} onChanges={() => onSide("history")} busy={trust.busy} problem={trust.problem} />;
    }
    if (trust.trust.unfinished) {
      return <SmartState label="This page is held back" line={<strong>{UNFINISHED_LINE}</strong>} note={UNFINISHED_NOTE} actions={[{ label: "Try again", main: true, disabled: trust.busy, run: () => void trust.runAgain() }, code, { label: "Fix with AI", run: fix }]} problem={trust.problem} />;
    }
    if (!info.ready) {
      const start = () => void import("./author/starter-picker").then((m) => m.chooseStarter({ turnInto: pagePath, onDone: again, backend: author }));
      return (
        <SmartState
          line={NO_VIEW_LINE}
          note={info.problems.length > 0 ? info.problems.map((line) => <span key={line}>{line} </span>) : undefined}
          actions={[{ label: "Start from a starter", main: true, run: start }, notes]}
        />
      );
    }
    return (
      <div className="kasten-smart-stage">
        <SmartFrame
          pagePath={pagePath}
          pageId={pageId}
          title={title}
          backend={asked}
          fill
          {...(settings.values ? { settings: settings.values } : {})}
          reloadKey={`${reload}:${info.webImages}:${trust.trust.code ?? ""}`}
          onEditCode={code.run}
          onFix={fix}
        />
      </div>
    );
  };

  const webImages = info?.webImages ?? false;
  const stamp = trust.trust?.stamp;
  const onPictures = useCallback(
    (allow: boolean) => {
      setProblem(null);
      asked.setWebImages(pagePath, allow, stamp).then(
        () => patch({ webImages: allow }),
        (err: unknown) => setProblem(failureWords(err)),
      );
    },
    [asked, pagePath, patch, stamp],
  );
  const shows = desktop && side === "smart" && info?.ready === true;
  const middle = useMemo(
    () => (
      <>
        <SmartTabs side={side === "code" ? "smart" : side} onSide={onSide} />
        {shows && (
          <SettingsButton settings={settings} label={settings.list.length > 0 ? "Settings and page options" : "Page options"} size="md">
            <Pictures allowed={webImages} problem={problem} onChange={onPictures} />
          </SettingsButton>
        )}
      </>
    ),
    [side, onSide, shows, settings, webImages, problem, onPictures],
  );

  const actions = desktop
    ? [
        ...(side === "smart" ? [{ id: "smart-reload", label: "Reload this page", icon: "refresh", onSelect: again } as const] : []),
        ...(side === "smart" || side === "code" ? [{ id: "smart-code", label: "Edit code", icon: "code", active: side === "code", onSelect: () => onSide(side === "code" ? "smart" : "code") } as const] : []),
      ]
    : [];

  return (
    <ViewFrame title={title} width="full" className="kasten-smart-page" middle={middle} actions={actions} more={more}>
      {side === "history" ? (
        <HistoryTab pagePath={pagePath} backend={asked} onRestored={again} />
      ) : side === "code" ? (
          <AuthorPane waiting={<Wait label="Opening the editor" />} pagePath={pagePath} pageId={pageId} title={title} backend={backend} author={author} />
      ) : (
        smart()
      )}
    </ViewFrame>
  );
}

/** The person's leave for pictures from the web, with what it means. */
function Pictures({ allowed, problem, onChange }: { allowed: boolean; problem: string | null; onChange(allow: boolean): void }) {
  return (
    <div className="kasten-smart-options">
      <label className="kasten-smart-check">
        <input type="checkbox" aria-describedby="kasten-smart-pictures-warning" checked={allowed} onChange={(event) => onChange(event.target.checked)} />
        <span>Allow pictures from the web</span>
      </label>
      <p id="kasten-smart-pictures-warning" className="kasten-smart-warning">
        {PICTURES_WARNING}
      </p>
      {problem && (
        <p role="alert" className="kasten-smart-allow-problem">
          {problem}
        </p>
      )}
    </div>
  );
}
