import "./smart.css";

import { useCallback, useEffect, useRef, useState } from "react";

import { inTauri } from "../../lib/api";
import { MAX_BLOCK_HEIGHT_PX, type SettingValues } from "../../lib/vault/smart-types";
import { Button } from "../../ui/Button";
import { useWorkspace } from "../workspace/store";
import { tauriSmartBackend, type SmartBackend } from "./backend";
import { BridgeHost, MIN_HEIGHT_PX } from "./bridge-host";
import { recorderFor } from "./author/snapshot";
import { ErrorChip } from "./ErrorChip";
import { useAppTheme, useDocumentVisible, useKeyboardInside, useOnScreen } from "./frame-hooks";
import { SMART_SANDBOX } from "./schema";
import { SmartLoading, SmartState } from "./SmartState";
import { forgetLeft, hasLeft, noteLeft, SLOW_START_MS, startGuard } from "./start-guard";
import { frameUrl } from "./urls";
import { onVaultChange } from "./vault-changes";
import { FAILED_LINE, failureWords, LEFT_LINE, LEFT_REPORT, NEEDS_APP_LINE, REFUSED_LINE, STARTING_LINE, STOPPED_BY_YOU_LINE, STOPPED_LINE } from "./words";

/** How tall a frame is before its page says what it needs. */
export const DEFAULT_HEIGHT_PX = 320;
/** A page that has just loaded is empty until its notes arrive: for this long it is not made lower. */
const SETTLE_MS = 1000;

export interface SmartFrameProps {
  /** The smart page's path, and the id its address is made with. */
  pagePath: string;
  pageId: string;
  /** What screen readers call the frame. */
  title: string;
  /** The file of the page's folder to show (`index.html`, or the entry of a named view). */
  entry?: string;
  /** The named view being shown (`![[Page#view]]`); the page is told. */
  view?: string;
  /** The height to start with, and the most the page may ask for. A block is never taller than 1200 px. */
  height?: number;
  maxHeight?: number;
  /** Fill the room the parent gives (a smart page opened on its own) instead of taking a height. */
  fill?: boolean;
  /** Changes when the frame must load again (the page's leave for web pictures changed, or its code did). */
  reloadKey?: string | number;
  /** The values of the page's settings; the page is told as they change, without loading again. */
  settings?: SettingValues;
  /** How the app is asked; the desktop app's own unless a test gives another. */
  backend?: SmartBackend;
  /** Show the small count of the page's errors under the frame (on by default). */
  showErrors?: boolean;
  /** Called when the page reported an error (the code editor shows the list itself). */
  onErrors?(): void;
  /** Called with the frame's secret when its document has loaded, which is when its scripts returned. */
  onLoaded?(frame: string): void;
  /** The height the frame settled on. */
  onHeight?(px: number): void;
  /** Ways to mend a page that failed or was stopped. */
  onEditCode?(): void;
  onFix?(): void;
}

type Stopped = "loop" | "person" | "left" | "refused";

/**
 * A smart page, in its sandboxed frame. The frame can only post messages to
 * the window; the bridge host answers them (see `bridge-host.ts`). It loads
 * when it is first scrolled into view, and while it is hidden or the window
 * is in the background its watches send nothing. A page that starts over and
 * over is taken out (see `start-guard.ts`).
 */
export function SmartFrame({ pagePath, pageId, title, entry = "index.html", view, height, maxHeight, fill = false, reloadKey, settings, backend, showErrors = true, onErrors, onLoaded, onHeight, onEditCode, onFix }: SmartFrameProps) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const host = useRef<BridgeHost | null>(null);
  const theme = useAppTheme();
  const paused = !useDocumentVisible();
  const screen = useOnScreen(box);
  const resting = paused || !screen.now;
  const keysInside = useKeyboardInside(frame);
  const limit = Math.min(maxHeight ?? MAX_BLOCK_HEIGHT_PX, MAX_BLOCK_HEIGHT_PX);
  const [px, setPx] = useState(() => Math.max(MIN_HEIGHT_PX, Math.min(height ?? DEFAULT_HEIGHT_PX, limit)));
  const [errorVersion, setErrorVersion] = useState(0);
  const asked = backend ?? tauriSmartBackend;
  const available = backend !== undefined || inTauri();
  /** The page and the code it has: other code gets a new chance. */
  const self = `${pageId}\u0000${reloadKey ?? ""}\u0000${entry}`;
  const [stoppedFor, setStoppedFor] = useState<{ self: string; why: Stopped } | null>(null);
  const setStopped = useCallback((why: Stopped | null) => setStoppedFor(why === null ? null : { self, why }), [self]);
  const stopped: Stopped | null = stoppedFor?.self === self ? stoppedFor.why : hasLeft(self) ? "left" : null;
  const loaded = available && screen.seen && stopped === null;
  // Each frame instance has a secret of its own, made by the app before the frame is shown: it is in
  // every address the frame loads from, and the app serves nothing for one it does not know.
  const [again, setAgain] = useState(0);
  const instance = `${pagePath}\u0000${pageId}\u0000${reloadKey ?? ""}\u0000${entry}\u0000${again}`;
  const [secret, setSecret] = useState<{ instance: string; frame: string } | null>(null);
  const [failed, setFailed] = useState<{ why: string } | null>(null);
  const frameToken = secret?.instance === instance ? secret.frame : null;
  /** The frame whose document has loaded; until then it is out of sight, so a page is never seen in the wrong colours. */
  const [shown, setShown] = useState<string | null>(null);
  const ready = frameToken !== null && shown === frameToken;

  const [guard] = useState(() => startGuard());
  const guarded = useRef(instance);
  // What the frame's host asks for as it goes: always the newest, so that none of it makes the host anew.
  const now = useRef({ theme, settings, limit, px, resting, onHeight, onErrors });
  now.current = { theme, settings, limit, px, resting, onHeight, onErrors };
  const settle = useRef<{ until: number; timer: ReturnType<typeof setTimeout> | null }>({ until: 0, timer: null });

  useEffect(() => {
    if (!loaded) return;
    // Other code, or a person's Reload: what the one before it did does not count.
    if (guarded.current !== instance) {
      guarded.current = instance;
      guard.reset();
    }
    if (guard.started(Date.now())) return setStopped("loop");
    let gone = false;
    let opened: string | null = null;
    setFailed(null);
    asked
      .openFrame(pagePath)
      .then((made) => {
        // Unmounted (or moved on) while the app was making it: end it at once.
        // A frame that cannot be closed is one the app has already forgotten.
        if (gone) return void asked.closeFrame(made).catch(() => {});
        opened = made;
        setSecret({ instance, frame: made });
      })
      .catch((err: unknown) => {
        if (!gone) setFailed({ why: failureWords(err, "") });
      });
    return () => {
      gone = true;
      // The frame goes first (it unmounts with this effect), then its secret stops being served.
      // A frame that cannot be closed is one the app has already forgotten.
      if (opened) void asked.closeFrame(opened).catch(() => {});
      // A tab kept ready out of sight cleans up its effects but keeps its elements: without a
      // secret the frame is taken out of the page, so a page nobody sees stops running.
      setSecret(null);
    };
  }, [loaded, asked, pagePath, instance, guard, setStopped]);

  useEffect(() => {
    if (!loaded || frameToken === null) return;
    const settling = settle.current;
    settling.until = Date.now() + SETTLE_MS;
    const take = (next: number) => {
      setPx(next);
      now.current.onHeight?.(next);
    };
    const bridge = new BridgeHost({
      pagePath,
      pageId,
      frameToken,
      ...(view ? { view } : {}),
      backend: asked,
      frame: () => frame.current?.contentWindow ?? null,
      theme: () => now.current.theme,
      settings: () => now.current.settings,
      onVaultChange,
      onOpen: (path) => useWorkspace.getState().openPath(path),
      onResize: (next) => {
        if (fill) return;
        if (settling.timer !== null) clearTimeout(settling.timer);
        settling.timer = null;
        const left = settling.until - Date.now();
        // Taller at once; lower only once the page has had its first notes, or the text under it would jump twice.
        if (next >= now.current.px || left <= 0) take(next);
        else settling.timer = setTimeout(() => take(next), left);
      },
      onDoor: (loads) => {
        if (guard.loaded(Date.now())) return setStopped("loop");
        // The first is greeted when the frame has loaded; the page has loaded itself again since.
        if (loads > 1) bridge.frameLoaded();
      },
      onEnded: (why) => {
        if (why === "left") {
          noteLeft(self);
          // For whoever mends the page. A report that is not kept changes nothing: the page is stopped all the same.
          void asked.report(pagePath, { kind: "error", message: LEFT_REPORT }, frameToken).catch(() => {});
        }
        setStopped(why);
      },
      onLeave: () => {
        if (document.activeElement === frame.current) box.current?.focus({ preventScroll: true });
      },
      onReported: () => {
        setErrorVersion((n) => n + 1);
        now.current.onErrors?.();
      },
      // Kept under the page's id, not its path: another page later made at the same path never inherits the answers.
      record: recorderFor(pageId || pagePath),
      get maxHeight() {
        return now.current.limit;
      },
    });
    bridge.setPaused(now.current.resting);
    const detach = bridge.attach(window);
    host.current = bridge;
    return () => {
      detach();
      bridge.dispose();
      host.current = null;
      if (settling.timer !== null) clearTimeout(settling.timer);
      settling.timer = null;
    };
  }, [loaded, frameToken, pagePath, pageId, view, asked, fill, guard, self, setStopped]);

  useEffect(() => {
    host.current?.setPaused(resting);
  }, [resting, loaded]);

  const sentTheme = useRef(theme);
  useEffect(() => {
    if (sentTheme.current === theme) return;
    sentTheme.current = theme;
    host.current?.sendTheme(theme);
  }, [theme]);

  const values = settings === undefined ? null : JSON.stringify(settings);
  const sentValues = useRef(values);
  useEffect(() => {
    if (sentValues.current === values) return;
    sentValues.current = values;
    host.current?.sendSettings();
  }, [values]);

  const restart = () => {
    forgetLeft(self);
    guard.reset();
    setFailed(null);
    setStopped(null);
    setAgain((n) => n + 1);
  };

  const body = () => {
    if (!available) return <SmartState line={NEEDS_APP_LINE} compact />;
    const mend = [...(onEditCode ? [{ label: "Edit code", run: onEditCode }] : []), ...(onFix ? [{ label: "Fix with AI", run: onFix }] : [])];
    if (stopped === "person") return <SmartState line={STOPPED_BY_YOU_LINE} actions={[{ label: "Try again", main: true, run: restart }, ...mend]} />;
    if (stopped === "left") return <SmartState alert line={`${LEFT_LINE}.`} actions={[...mend, { label: "Try again", run: restart }]} />;
    if (stopped === "refused") return <SmartState alert line={`${REFUSED_LINE}.`} actions={[{ label: "Try again", main: true, run: restart }]} />;
    if (stopped === "loop") return <Looped pagePath={pagePath} backend={asked} actions={[{ label: "Try again", main: true, run: restart }, ...mend]} />;
    if (failed) return <SmartState alert line={`${FAILED_LINE}.`} error={failed.why} actions={[{ label: "Try again", main: true, run: restart }, ...mend]} />;
    if (!loaded || frameToken === null) return <SmartLoading height={fill ? undefined : px} />;
    return (
      <>
        <iframe
          key={frameToken}
          ref={frame}
          src={asked.address?.(frameToken, pageId, entry) ?? frameUrl(frameToken, pageId, entry)}
          title={title}
          // Its own scripts and nothing else: no same-origin, no popups, no top navigation, no forms.
          sandbox={SMART_SANDBOX}
          referrerPolicy="no-referrer"
          className="kasten-smart-frame"
          data-ready={ready || undefined}
          style={fill ? undefined : { height: px }}
          onLoad={() => {
            settle.current.until = Date.now() + SETTLE_MS;
            host.current?.frameLoaded();
            setShown(frameToken);
            // Not noted: the app then asks before it starts this page again after a restart, which loses nothing.
            void asked.frameLoaded?.(pagePath, frameToken).catch(() => {});
            onLoaded?.(frameToken);
          }}
        />
        {!ready && <Starting onStop={() => setStopped("person")} />}
      </>
    );
  };

  return (
    <div ref={box} className="kasten-smart" data-fill={fill ? "true" : "false"} data-keys={keysInside || undefined} tabIndex={-1} role="group" aria-label={title}>
      {body()}
      {available && screen.seen && showErrors && (frameToken !== null || stopped !== null) && <ErrorChip pagePath={pagePath} backend={asked} version={errorVersion} onFix={onFix} />}
    </div>
  );
}

/** Over a frame that has not loaded: nothing, then a word, then, when it takes far too long, a way to stop it. */
function Starting({ onStop }: { onStop(): void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_START_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!slow) return <SmartLoading over />;
  return (
    <div className="kasten-smart-loading" data-over="true" role="status">
      <span className="kasten-smart-slow">
        {STARTING_LINE}…
        <Button size="sm" onClick={onStop}>
          Stop
        </Button>
      </span>
    </div>
  );
}

/** A page that kept starting over, with the last thing it said went wrong. */
function Looped({ pagePath, backend, actions }: { pagePath: string; backend: SmartBackend; actions: Parameters<typeof SmartState>[0]["actions"] }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    backend.errors(pagePath).then(
      (log) => live && setError(log.records.at(-1)?.message ?? null),
      () => {
        // The state says enough without it.
      },
    );
    return () => {
      live = false;
    };
  }, [backend, pagePath]);
  return <SmartState alert line={`${STOPPED_LINE}.`} error={error} actions={actions} />;
}
