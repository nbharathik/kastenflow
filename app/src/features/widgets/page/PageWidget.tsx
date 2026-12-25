// A widget in a page, with what a person can do to it: its settings, changing
// it by asking, and its lines as text. The buttons stand at its top right and
// show on hover, while something in it has the keys, and while it is picked.

import "./page-widget.css";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, IconButton } from "../../../ui/Button";
import type { WidgetOpen, WidgetSpec } from "../../pages/editor/links";
import { Popup } from "../../pages/page/Popup";
import { liveBlocks } from "../ask/live-blocks";
import { change } from "../model/change";
import { read } from "../model/read";
import type { WidgetHost } from "../view/host";
import { WidgetView } from "../view/WidgetView";
import { TextOfWidget } from "./TextOfWidget";

const WidgetSettings = lazy(() => import("../settings/WidgetSettings").then((m) => ({ default: m.WidgetSettings })));
const AskBlock = lazy(() => import("../ask/AskBlock").then((m) => ({ default: m.AskBlock })));
const FormSetup = lazy(() => import("../../forms/FormSetup").then((m) => ({ default: m.FormSetup })));

/** The page around a widget that a model is told of, on each side of it. */
const AROUND = 2000;

export function PageWidget({ spec, path, title }: { spec: WidgetSpec; path: string | null; title: string }) {
  const latest = useRef(spec);
  latest.current = spec;
  /** The lines as last written: a second change made before the page has shown the first builds on it. */
  const lines = useRef(spec.source);
  lines.current = spec.source;
  const [open, setOpen] = useState<WidgetOpen | null>(spec.open ?? null);
  useEffect(() => {
    if (spec.open) setOpen(spec.open);
  }, [spec]);
  const settingsButton = useRef<HTMLButtonElement>(null);

  const write = useCallback((source: string, gather = false) => {
    lines.current = source;
    latest.current.write(source, gather);
  }, []);
  const host = useMemo<WidgetHost>(
    () => ({
      place: "page",
      editable: spec.editable,
      fills: spec.editable || spec.path !== undefined,
      settings: spec.editable ? () => setOpen("settings") : spec.path === undefined ? undefined : () => void import("../../forms/open").then((m) => m.openForm(spec.path!, "setup")),
      pagePath: path,
      pageBody: () => latest.current.body(),
      change: (at, changes, how) => write(change(lines.current, at, changes), how?.gather),
      source: () => lines.current,
      replace: (source) => write(source),
    }),
    [spec.editable, spec.path, path, write],
  );
  const close = useCallback(() => setOpen(null), []);
  /** Closes it with the block picked: the page would otherwise take the keys with its caret somewhere else. */
  const leave = useCallback(() => {
    setOpen(null);
    latest.current.leave();
  }, []);
  const asks = liveBlocks();

  // A form is set up where it stands, not in a popup over it.
  const form = useMemo(() => (/^\s*form\b/im.test(spec.source) ? read(spec.source).part : null), [spec.source]);
  const setup = open === "settings" && spec.editable && form?.kind === "form";

  if (open === "text") return <TextOfWidget source={spec.source} onDone={(source) => (write(source), leave())} onCancel={leave} />;
  return (
    <div className={`kasten-page-widget${open ? " is-open" : ""}`}>
      {setup ? (
        <Suspense fallback={<div className="kasten-widget-coming" aria-hidden="true" />}>
          <FormSetup part={form} host={host} onDone={close} onText={() => setOpen("text")} />
        </Suspense>
      ) : (
        <WidgetView source={spec.source} host={host} />
      )}
      {spec.editable && (
        <div className="kasten-widget-tools">
          {asks && <IconButton size="sm" icon="sparkle" label="Change it by asking" onClick={() => setOpen("ask")} />}
          <IconButton ref={settingsButton} size="sm" icon="sliders" label={form?.kind === "form" ? "Set up this form" : "Widget settings"} aria-haspopup={form?.kind === "form" ? undefined : "dialog"} aria-expanded={open === "settings"} onClick={() => setOpen((was) => (was === "settings" ? null : "settings"))} />
        </div>
      )}
      {open === "settings" && !setup && spec.editable && (
        // Outside the popup, so that the first field is there when it takes the keys.
        <Suspense fallback={null}>
          <Popup label="Widget settings" className="kasten-widget-settings" anchor={settingsButton} onClose={leave}>
            <WidgetSettings source={spec.source} path={[]} host={host} />
            <div className="kasten-widget-settings-foot">
              <Button tone="quiet" onClick={() => setOpen("text")}>
                Edit as text
              </Button>
              <Button tone="quiet" onClick={() => latest.current.remove()}>
                Delete
              </Button>
            </div>
          </Popup>
        </Suspense>
      )}
      {open === "ask" && spec.editable && (
        <Suspense fallback={null}>
          <AskBlock host={host} current={spec.source} page={{ title, before: spec.body().slice(0, AROUND), after: "" }} onTake={(source) => (write(source), close())} onClose={leave} />
        </Suspense>
      )}
    </div>
  );
}
