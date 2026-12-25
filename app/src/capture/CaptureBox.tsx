// The box for a quick note, over any app and over the window: type, Tab to
// choose where it goes, Enter to keep it, Ctrl+Enter to keep and open it. What
// was understood stands under the words. A pasted picture or file is kept in
// the vault and linked.
// The place button (or Ctrl+K) opens a picker that narrows the places and
// any page as you type; recent places come first. Esc, or clicking away,
// hides the box and keeps the draft for next time. Saving goes through the
// same core commands as the main window, which then hears what was captured.

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type WheelEvent } from "react";

import { usePrefs } from "../features/workspace/prefs";
import { editorKeys } from "../features/shortcuts/editor-keys";
import type { Thought } from "../lib/read-thought";
import type { NoteMeta, VaultClient } from "../lib/vault/types";
import type { FoundForm } from "../features/forms/find";
import type { Captured } from "./save";
import { tagsByUse } from "./tags";
import { aimOf, INBOX, MAX_RECENT, nextTarget, orderedTargets, placeName, readRecent, remember, wheelStep, type Places, type Target } from "./targets";
import { ThoughtRow } from "./ThoughtRow";
import { useThought } from "./use-thought";

const DRAFT = "kasten.capture.draft";
const RECENT = "kasten.capture.recent";
/** How tall the window grows to while the picker is open, in pixels. */
const PICKER_HEIGHT = 420;
const BOX_HEIGHT = 200;

export interface CaptureHost {
  client: VaultClient;
  /** Hides the box; the draft stays. */
  hide(): void;
  /** Tells the main window what was kept, and hides. */
  done(captured: Captured): void;
  /** Keeps a thought in its own way; null when it could not and said so. */
  keep?(thought: Thought, target: Target, open: boolean): Promise<Captured | null>;
  /** The notes there are, when they are known without asking. */
  notes?(): readonly NoteMeta[];
  /** Places offered right after the Inbox: the page behind the box, and its project. */
  here?: readonly Target[];
  /** Calls `then` each time the box opens; returns how to stop. */
  onOpen(then: () => void): () => void;
  /** Goes to a page with a form; without it the main window is told to. */
  form?(path: string): void;
  /** Gives the window room for the picker (a height), and takes it back. */
  resize?(height: number): void;
}

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // No storage: the draft and the recent places last while the window does.
  }
}

const projectsOf = (notes: readonly NoteMeta[]) => notes.filter((n) => n.kind === "project" && n.project).map((n) => ({ slug: n.project!, title: n.title }));
// A project's own page is offered as the project.
const pagesOf = (notes: readonly NoteMeta[]) => notes.filter((n) => n.kind !== "template" && n.kind !== "project").map((n) => ({ path: n.path, title: n.title, modified: n.modified }));
const NO_NOTES: readonly NoteMeta[] = [];

export function CaptureBox({ host }: { host: CaptureHost }) {
  const [text, setText] = useState(() => load(DRAFT) ?? "");
  const [notes, setNotes] = useState<readonly NoteMeta[]>(() => host.notes?.() ?? NO_NOTES);
  const [recent, setRecent] = useState<Target[]>(() => readRecent(load(RECENT)));
  const [target, setTarget] = useState<Target>(INBOX);
  const [picking, setPicking] = useState(false);
  const [forms, setForms] = useState<readonly FoundForm[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastWheel = useRef(0);

  const weekStart = usePrefs((s) => s.weekStart);
  const { here } = host;
  const places = useMemo<Places>(() => ({ projects: projectsOf(notes), recent: here ? [INBOX, ...here, ...recent] : recent, pages: pagesOf(notes) }), [notes, recent, here]);
  // Tab and the wheel go round the places in the order the picker lists them.
  const targets = useMemo(() => orderedTargets(places), [places]);

  const reading = useMemo(() => ({ weekStart, projects: places.projects, tags: tagsByUse(notes) }), [weekStart, places, notes]);
  const write = useCallback((next: string) => {
    setText(next);
    store(DRAFT, next);
  }, []);
  const field = useThought({ text, setText: write, box, reading });
  const TargetPicker = field.code?.TargetPicker;
  /** Where it goes as it stands: a project it names comes first. */
  const aim = aimOf(target, field.thought);

  const refresh = useCallback(() => {
    // Each time it opens, the box is ready to type in, the picker shut.
    setPicking(false);
    box.current?.focus();
    if (host.notes) return setNotes(host.notes());
    host.client.list().then(setNotes, () => {
      // Without the list there are still the Inbox and the journal, and the words are kept as they are.
    });
  }, [host]);
  useEffect(() => {
    refresh();
    return host.onOpen(refresh);
  }, [host, refresh]);

  // The window grows while the picker is open, and shrinks back after it.
  const sized = useRef(BOX_HEIGHT);
  useEffect(() => {
    const wanted = picking ? PICKER_HEIGHT : BOX_HEIGHT;
    if (sized.current === wanted) return;
    sized.current = wanted;
    host.resize?.(wanted);
  }, [host, picking]);
  useEffect(
    () => () => {
      if (sized.current !== BOX_HEIGHT) host.resize?.(BOX_HEIGHT);
    },
    [host],
  );

  // The forms are looked for when a place is asked for, not before.
  useEffect(() => {
    if (!picking) return;
    let live = true;
    import("../features/forms/find")
      .then((m) => m.findForms(host.client))
      .then(
        (found) => live && setForms(found),
        () => {
          // Without them the picker still has every other place.
        },
      );
    return () => {
      live = false;
    };
  }, [picking, host]);

  const closePicker = () => {
    setPicking(false);
    box.current?.focus();
  };
  /** A form is filled in on its page: what is written here begins its entry, when it has none yet. */
  const fill = async (form: FoundForm) => {
    const { beginWith } = await import("../features/forms/drafts");
    if (text.trim() && beginWith(form.page, form.spec.tag, text)) write("");
    if (host.form) host.form(form.path);
    else host.done({ path: form.path, title: form.title, place: form.title, open: true });
  };
  const choose = (next: Target) => {
    const form = next.kind === "page" ? forms.find((one) => one.path === next.path) : undefined;
    if (form) return void fill(form);
    setTarget(next);
    closePicker();
  };

  const save = async (open: boolean) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const thought = await field.read();
      const captured = host.keep ? await host.keep(thought, target, open) : await (await import("./save")).saveCapture(host.client, target, thought);
      if (captured) {
        const next = remember(recent, aimOf(target, thought)).slice(0, MAX_RECENT);
        setRecent(next);
        store(RECENT, JSON.stringify(next));
        // Words typed meanwhile are the next note's.
        if (box.current?.value === text) write("");
        field.reset();
        host.done(open ? { ...captured, open } : captured);
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  /** Keeps files in the vault and writes their links where the caret is. */
  const take = async (event: ClipboardEvent | DragEvent, files: readonly File[]) => {
    if (files.length === 0) return;
    event.preventDefault();
    setProblem(null);
    const { addFiles } = await import("./files");
    const { links, problem } = await addFiles(host.client, files);
    if (problem) setProblem(problem);
    const el = box.current;
    if (!el || links.length === 0) return;
    const [was, from, to] = [el.value, el.selectionStart, el.selectionEnd];
    const added = `${from > 0 && !/\s$/.test(was.slice(0, from)) ? "\n" : ""}${links.join("\n")}`;
    write(was.slice(0, from) + added + was.slice(to));
    requestAnimationFrame(() => el.setSelectionRange(from + added.length, from + added.length));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || field.onKeyDown(event)) return;
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void save(mod);
    } else if (event.key === "Tab") {
      event.preventDefault();
      setTarget((at) => nextTarget(targets, at, event.shiftKey));
    } else if (mod && event.key.toLowerCase() === "k") {
      event.preventDefault();
      // The window's own Ctrl+K stays out of it.
      event.stopPropagation();
      setPicking(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      host.hide();
    }
  };

  // The wheel over the place button goes round the places too.
  const onWheel = (event: WheelEvent) => {
    const step = wheelStep(event.deltaY);
    const now = Date.now();
    if (step === 0 || now - lastWheel.current < 90) return;
    lastWheel.current = now;
    setTarget((at) => nextTarget(targets, at, step < 0));
  };

  return (
    <div className="kasten-capture">
      <div className="kasten-capture-main">
        <textarea
          ref={box}
          autoFocus
          value={text}
          onChange={(e) => {
            write(e.target.value);
            field.moved();
          }}
          onSelect={field.moved}
          onKeyDown={onKeyDown}
          onPaste={(e) => void take(e, [...e.clipboardData.files])}
          onDrop={(e) => void take(e, [...e.dataTransfer.files])}
          placeholder="Write a note, or [] for a to-do"
          aria-label="Quick note"
          spellCheck
          className="kasten-capture-text"
        />
        {picking && TargetPicker && <TargetPicker places={places} forms={forms} current={target} onPick={choose} onClose={closePicker} />}
      </div>
      {/* The picker covers what stands above the footer. */}
      {!picking && <ThoughtRow field={field} clips={aim.kind === "inbox"} className="kasten-capture-row" />}
      <footer className="kasten-capture-foot">
        <button
          type="button"
          className="kasten-capture-target"
          aria-label={`Keep in ${placeName(aim)}; Tab changes it, or click to choose`}
          aria-haspopup="dialog"
          aria-expanded={picking}
          onClick={() => setPicking((open) => !open)}
          onWheel={onWheel}
        >
          → {placeName(aim)}
        </button>
        {problem ? (
          <span role="alert" className="kasten-capture-problem">
            {problem}
          </span>
        ) : (
          <span className="kasten-capture-hint">{`Tab place · Enter keep · ${editorKeys("Ctrl+Enter")} open`}</span>
        )}
      </footer>
    </div>
  );
}
