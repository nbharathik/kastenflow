// The panel of one animation: what it shows, what it is called, how it starts, its inputs, and its program. A page, a deck and a
// whiteboard open the same one. Words are saved as a field is left, the program with Save or Ctrl+S, each as one change with Undo.

import "../animations.css";

import { type AnimationSettings, readAnimation } from "@kasten-slides/animation";
import { useEffect, useId, useMemo, useState } from "react";

import type { AnimationDoc } from "../../../lib/vault/animation-types";
import { said } from "../../../lib/said";
import { Button, IconButton } from "../../../ui/Button";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { Modal } from "../../../ui/Modal";
import { Segmented } from "../../../ui/Segmented";
import { onAssetFiles } from "../../slides/events";
import { useWorkspace } from "../../workspace/store";
import { InputsSection } from "../data/InputsSection";
import { drawStill, saveChange } from "../draw";
import { askForAnimation } from "../open";
import { ProgramEditor } from "./ProgramEditor";

type Side = "details" | "code";

export function AnimationPanel({ path, code: atCode, onClose }: { path: string; code: boolean; onClose: () => void }) {
  const client = useWorkspace((s) => s.client);
  const toast = useWorkspace((s) => s.toast);
  const heading = useId();
  const [side, setSide] = useState<Side>(atCode ? "code" : "details");
  const [doc, setDoc] = useState<AnimationDoc | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!client) return;
    let gone = false;
    const load = () =>
      client.animation(path).then(
        (next) => !gone && setDoc((was) => (was?.hash === next.hash ? was : next)),
        (err: unknown) => !gone && setProblem(err instanceof Error ? err.message : String(err)),
      );
    void load();
    const stop = onAssetFiles((paths) => paths.includes(path) && void load());
    return () => {
      gone = true;
      stop();
    };
  }, [client, path]);

  const program = doc?.codeHash;
  useEffect(() => {
    if (!client || !program) return;
    let gone = false;
    client.animationKnown(program).then(
      (yes) => !gone && setKnown(yes),
      // It waits for Play then.
      () => !gone && setKnown(false),
    );
    return () => {
      gone = true;
    };
  }, [client, program]);
  const allow = () => {
    setKnown(true);
    // Not kept: it is asked again next time.
    if (program) client?.allowAnimation(program).catch(() => {});
  };

  const file = useMemo(() => (doc ? readAnimation(doc.text) : null), [doc]);
  const dirty = file !== null && typed !== null && typed !== file.code;

  /** Makes a change, and offers to take exactly it back. */
  const change = async (what: { code?: string; settings?: Partial<AnimationSettings> }, words: string) => {
    if (!client || !doc || !file) return false;
    setBusy(true);
    try {
      const next = await saveChange(client, doc, what);
      setDoc(next);
      const { code, still } = file;
      // Keys the change brought are taken out again, the others get their old words back.
      const now = readAnimation(next.text).settings;
      const settings = Object.fromEntries(Object.keys({ ...now, ...file.settings }).map((key) => [key, file.settings[key] ?? null])) as Partial<AnimationSettings>;
      if (next.hash !== doc.hash) {
        toast(words, {
          label: "Undo",
          run: async () => {
            const back = await client.editAnimation(path, { code, still, settings }, next.hash);
            setDoc(back);
            setTyped(null);
            setRevision((n) => n + 1);
            return true;
          },
          fits: async () => (await client.animation(path)).hash === next.hash,
        });
      }
      return true;
    } catch (err) {
      said("Could not save the animation")(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!dirty || busy) return;
    const kept = typed;
    if (await change({ code: kept }, "Saved the animation")) setTyped((now) => (now === kept ? null : now));
  };
  const close = () => (dirty ? setLeaving(true) : onClose());

  const title = file?.settings.title ?? "Animation";
  return (
    <Modal labelledBy={heading} onClose={close} className="kasten-animation-panel">
      <header className="kasten-animation-panel-head">
        <h2 id={heading}>{title}</h2>
        {side === "code" && (
          <Button size="sm" tone="primary" disabled={!dirty || busy} onClick={() => void save()}>
            Save
          </Button>
        )}
        <Button size="sm" tone="quiet" icon="sparkle" onClick={() => askForAnimation({ from: path })} disabled={!file || dirty}>
          Change it
        </Button>
        <Segmented<Side>
          label="What is shown"
          value={side}
          onChange={setSide}
          choices={[
            { value: "details", label: "Details" },
            { value: "code", label: "Code" },
          ]}
        />
        <IconButton icon="close" label="Close" onClick={close} />
      </header>
      {problem && !file && (
        <p role="status" className="px-5 pb-6 text-13 text-muted">
          This animation cannot be opened. {problem}
        </p>
      )}
      {file && doc && client && (
        <ProgramEditor
          settings={file.settings}
          initial={file.code}
          revision={revision}
          editing={side === "code"}
          trusted={known}
          onTrust={allow}
          onChange={setTyped}
          onSave={() => void save()}
          side={
            <>
              <Details key={doc.hash} settings={file.settings} onSave={(settings) => void change({ settings }, "Saved the animation")} />
              <InputsSection doc={doc} file={file} onChanged={setDoc} />
              <div>
                <Button
                  size="sm"
                  icon="refresh"
                  disabled={busy || !known}
                  onClick={() => {
                    setBusy(true);
                    drawStill(client, path)
                      .then(setDoc, said("Could not draw it"))
                      .finally(() => setBusy(false));
                  }}
                >
                  Draw the still again
                </Button>
              </div>
            </>
          }
        />
      )}
      {leaving && (
        <ConfirmDialog title="Leave without saving?" confirm="Leave" danger onConfirm={onClose} onClose={() => setLeaving(false)}>
          The changed code is not saved yet.
        </ConfirmDialog>
      )}
    </Modal>
  );
}

function Details({ settings, onSave }: { settings: AnimationSettings; onSave(change: Partial<AnimationSettings>): void }) {
  const [title, setTitle] = useState(settings.title);
  const [about, setAbout] = useState(settings.description ?? "");
  const words = (key: "title" | "description", value: string) => {
    const next = value.trim();
    if (next !== (settings[key] ?? "") && (next || key === "description")) onSave({ [key]: next });
  };
  return (
    <>
      <label>
        Title
        <input className="ui-field" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => words("title", title)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      </label>
      <label>
        Description
        <textarea className="ui-field" rows={3} value={about} placeholder="What it shows, for people who cannot see it" onChange={(e) => setAbout(e.target.value)} onBlur={() => words("description", about)} />
      </label>
      <div className="flex items-center justify-between gap-3">
        <span>Starts</span>
        <Segmented<"auto" | "click">
          label="Starts"
          radio
          value={settings.start ?? "auto"}
          onChange={(start) => onSave({ start })}
          choices={[
            { value: "auto", label: "When seen" },
            { value: "click", label: "On Play" },
          ]}
        />
      </div>
      <label className="!flex-row items-center justify-between">
        Begin again at the end
        <input type="checkbox" checked={settings.loop === true} onChange={(e) => onSave({ loop: e.target.checked })} />
      </label>
    </>
  );
}
