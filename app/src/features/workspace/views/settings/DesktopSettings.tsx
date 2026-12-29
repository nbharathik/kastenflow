// Settings → Quick note and notifications: closing the window keeps Kasten running in the tray,
// the quick capture shortcut, notifications while in the background, and
// reminders of to-dos with an hour.

import { useEffect, useState } from "react";

import { inTauri } from "../../../../lib/api";
import { Button } from "../../../../ui/Button";
import { useWorkspace } from "../../store";
import { useReminders } from "../../../reminders/store";
import { captureShortcut, desktopPrefs, REMIND_BEFORE, setCaptureShortcut, setDesktopPrefs, shortcutFrom, USUAL_REMIND_BEFORE, type CaptureShortcut, type DesktopChange, type DesktopPrefs } from "./desktop";
import { Group, resetOf, Row, Switch } from "./parts";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function DesktopSettings() {
  const [prefs, setPrefs] = useState<DesktopPrefs | null>(null);
  const [shortcut, setShortcut] = useState<CaptureShortcut | null>(null);
  const [recording, setRecording] = useState(false);
  const desktop = inTauri();
  const { toast } = useWorkspace.getState();

  useEffect(() => {
    if (!desktop) return;
    desktopPrefs().then(setPrefs, () => {});
    captureShortcut().then(setShortcut, () => {});
  }, [desktop]);

  if (!desktop) {
    return (
      <Group title="Quick note and notifications">
        <Row id="desktop.about">
          <span className="text-13 text-muted">Needs the desktop app</span>
        </Row>
      </Group>
    );
  }

  const change = (next: DesktopChange) =>
    setDesktopPrefs(next).then(setPrefs, (err: unknown) => toast(message(err), "failed"));
  const record = (value: string | null) => {
    setRecording(false);
    setCaptureShortcut(value).then(
      (now) => {
        setShortcut(now);
        toast(`The quick note shortcut is now ${now.label}`);
      },
      (err: unknown) => toast(message(err), "failed"),
    );
  };

  return (
    <Group title="Quick note and notifications">
      {prefs && !prefs.mac && <Switch id="desktop.keepRunning" usual checked={prefs.keepRunning} onChange={(keepRunning) => change({ keepRunning })} />}
      {shortcut && (
        <Row
          id="desktop.capture"
          detail={
            shortcut.wayland ? (
              <>
                This desktop doesn't let apps take a shortcut everywhere. Add one in your desktop's keyboard settings that runs <code className="font-mono text-12">{shortcut.command}</code>.
              </>
            ) : shortcut.taken ? (
              <span role="status" className="text-warning">
                Another app or the system has {shortcut.label}, so it does nothing here. Choose another.
              </span>
            ) : undefined
          }
        >
          {!shortcut.wayland && (
            <div className="flex items-center gap-1.5">
              <Button
                className="min-w-[120px] font-mono"
                aria-label={recording ? "Press the new shortcut" : `Change the quick note shortcut, now ${shortcut.label}`}
                onClick={() => setRecording(true)}
                onBlur={() => setRecording(false)}
                onKeyDown={(event) => {
                  if (!recording) return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.key === "Escape") return setRecording(false);
                  const next = shortcutFrom(event, Boolean(prefs?.mac));
                  if (next) record(next);
                }}
              >
                {recording ? "Press keys…" : shortcut.label}
              </Button>
              <Button tone="quiet" icon="undo" onClick={() => record(null)}>
                Default
              </Button>
            </div>
          )}
        </Row>
      )}
      {prefs && <Switch id="desktop.notifications" usual checked={prefs.notifications} onChange={(notifications) => change({ notifications })} />}
      {prefs && (
        <Switch
          id="desktop.reminders"
          usual={false}
          detail={prefs.reminders && !prefs.notifications ? "Nothing is shown while Notifications are off" : undefined}
          checked={prefs.reminders}
          onChange={(reminders) => {
            // Chosen here, so the window has nothing left to ask.
            useReminders.setState({ ask: false });
            return change({ reminders });
          }}
        />
      )}
      {prefs && (
        <Row id="desktop.remindBefore" {...resetOf(prefs.remindBefore, USUAL_REMIND_BEFORE, (remindBefore) => change({ remindBefore }))}>
          <select aria-label="When to remind me" disabled={!prefs.reminders} value={prefs.remindBefore} onChange={(event) => void change({ remindBefore: Number(event.target.value) })} className="ui-field kasten-set-select">
            {REMIND_BEFORE.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 0 ? "At the time" : `${minutes} minutes before`}
              </option>
            ))}
          </select>
        </Row>
      )}
      {prefs && <Switch id="desktop.remindNames" usual={false} checked={prefs.remindNames} onChange={(remindNames) => change({ remindNames })} />}
    </Group>
  );
}
