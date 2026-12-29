// The short form of a new skill, with the skill beside it as it will read.
// What is typed is kept while the dialog is closed, until the skill is added.

import { useState } from "react";

import type { SkillKind } from "../../lib/vault/project-types";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { Segmented } from "../../ui/Segmented";
import { useWorkspace } from "../workspace/store";
import { makeSkill } from "./changes";
import { KINDS, PLACE_NAMES, PLACES } from "./model";
import { keepDraft, type Start, useSkillAsk } from "./request";
import { SkillText } from "./SkillText";

/** What to write, by kind: shown while the field is empty. */
const HINTS: Record<SkillKind, { title: string; when: string; body: string }> = {
  skill: { title: "Meeting notes", when: "When I give you rough notes of a meeting", body: "Say what to do, step by step, in the words you would use to a new colleague.\n\nSay what to leave out, and when to ask you." },
  style: { title: "How I write", when: "Whenever you write text for me", body: "Say how it should read or look, with an example of what you like and one of what you do not." },
  memory: { title: "About me", when: "Whenever it helps to know who I am", body: "Who you are and what you work on.\nWho you write for, and what they know already.\nAnything to always do, or never do." },
};

/** Longer than this, an assistant follows it less well. */
const LONG = 600;
const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

export function WriteSkill({ onDone }: { onDone: () => void }) {
  const draft = useSkillAsk((s) => s.draft);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { title = "", kind = "skill", for: places = [], when = "", body = "" } = draft;
  const hint = HINTS[kind];
  const words = count(body);
  const change = (part: Start) => {
    setProblem(null);
    keepDraft({ ...draft, ...part });
  };
  const add = async (open: boolean) => {
    if (saving) return;
    if (!title.trim()) return setProblem("Give it a name");
    if (!body.trim()) return setProblem("Say what to do, in a few plain lines");
    setSaving(true);
    const made = await makeSkill({ title, kind, for: places, when, body });
    setSaving(false);
    if ("problem" in made) return setProblem(made.problem);
    keepDraft({});
    onDone();
    if (open) useWorkspace.getState().openPath(made.note.meta.path);
  };
  return (
    <form
      className="kasten-skill-way"
      onSubmit={(event) => {
        event.preventDefault();
        void add(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        void add(false);
      }}
    >
      <div className="kasten-skill-two">
        <div className="kasten-skill-form">
          <Segmented radio label="What it is" value={kind} choices={[{ value: "skill", label: "How to do it" }, { value: "style", label: "Look and sound" }, { value: "memory", label: "About me" }]} onChange={(to) => change({ kind: to })} />
          <label>
            Name
            <input autoFocus className="ui-field" value={title} maxLength={200} placeholder={hint.title} onChange={(event) => change({ title: event.target.value })} />
          </label>
          <label>
            When to use it
            <input className="ui-field" value={when} maxLength={300} placeholder={hint.when} onChange={(event) => change({ when: event.target.value })} />
          </label>
          <fieldset>
            <legend className="mb-1.5">For</legend>
            <div className="kasten-skill-chips">
              <Chip selected={places.length === 0} onClick={() => change({ for: [] })}>
                Anything
              </Chip>
              {PLACES.map((place) => (
                <Chip key={place} selected={places.includes(place)} onClick={() => change({ for: places.includes(place) ? places.filter((p) => p !== place) : [...places, place] })}>
                  {PLACE_NAMES[place]}
                </Chip>
              ))}
            </div>
          </fieldset>
          <label className="is-text">
            What to do
            <textarea className="ui-field" value={body} placeholder={hint.body} onChange={(event) => change({ body: event.target.value })} />
          </label>
        </div>
        <SkillText label="Preview" title={title} when={when} body={body} empty="This is what your AI will read." />
      </div>
      <footer>
        {problem ? (
          <p role="alert">{problem}</p>
        ) : (
          <p className="is-note">{words > LONG ? `${words.toLocaleString()} words. Shorter skills are followed better.` : words > 0 ? `${words.toLocaleString()} ${words === 1 ? "word" : "words"}` : KINDS.find((k) => k.id === kind)!.short}</p>
        )}
        <Button disabled={saving} onClick={() => void add(true)}>
          Add and open
        </Button>
        <Button type="submit" tone="primary" disabled={saving}>
          Add skill
        </Button>
      </footer>
    </form>
  );
}
