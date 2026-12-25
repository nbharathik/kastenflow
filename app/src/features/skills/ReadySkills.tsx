// Skills that are written already: the list at the left, the whole text of the
// one it is on at the right, and one button to add it.

import { useEffect, useMemo, useState } from "react";

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { useListKeys } from "../../ui/useListKeys";
import { useWorkspace } from "../workspace/store";
import { makeSkill } from "./changes";
import { forWords, skillsOf } from "./model";
import { READY, type ReadySkill } from "./ready";
import { askSkill } from "./request";
import { SkillText } from "./SkillText";

const IDS = READY.map((r) => r.id);
const draftOf = ({ title, kind, for: places, when, body }: ReadySkill) => ({ title, kind, for: places, when, body });

/** Adds a ready one as it is; what went wrong, or null. */
export async function addReady(ready: ReadySkill, quiet = false): Promise<string | null> {
  const made = await makeSkill(draftOf(ready), quiet);
  return "problem" in made ? made.problem : null;
}

/** The titles of the skills there are, in small letters. */
export function useTaken(): ReadonlySet<string> {
  const notes = useWorkspace((s) => s.notes);
  return useMemo(() => new Set(skillsOf(notes).map((s) => s.title.toLowerCase())), [notes]);
}

export function ReadySkills({ first }: { first?: string }) {
  const [at, setAt] = useState(first ?? IDS[0]!);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const taken = useTaken();
  const there = (r: ReadySkill) => taken.has(r.title.toLowerCase());
  const ready = READY.find((r) => r.id === at) ?? READY[0]!;
  const add = async (id: string) => {
    const one = READY.find((r) => r.id === id);
    if (!one || saving || there(one)) return;
    setSaving(true);
    // Its row says "Added"; a note at the foot would lie over the button for the next one.
    setProblem(await addReady(one, true));
    setSaving(false);
    // The button is off now: the arrows go on in the list.
    keys.goTo(id);
  };
  const show = (id: string) => {
    setAt(id);
    setProblem(null);
  };
  // Space shows the text at the right as elsewhere it opens a page beside; Enter and a click do the same.
  const keys = useListKeys({ rows: IDS, main: true, onOpen: show, onPeek: (id) => id && show(id), peek: at, textOf: (id) => READY.find((r) => r.id === id)?.title ?? "" });
  // The list begins on the one whose text shows.
  const [begin] = useState(at);
  useEffect(() => void keys.goTo(begin, false), [keys, begin]);
  return (
    <div className="kasten-skill-way">
      <div className="kasten-skill-two">
        <div className="kasten-skill-scroll">
          <RowList label="Ready skills" keys={keys}>
            {READY.map((r) => (
              <Row
                key={r.id}
                id={r.id}
                title={r.title}
                detail={r.when}
                facts={[there(r) ? <span key="there"><Icon name="check" className="size-3.5" />Added</span> : <span key="for">{forWords(r.for)}</span>]}
              />
            ))}
          </RowList>
        </div>
        <SkillText key={ready.id} label={`The text of ${ready.title}`} title={ready.title} when={ready.when} body={ready.body} />
      </div>
      <footer>
        {problem ? <p role="alert">{problem}</p> : <p className="is-note">It becomes a page of yours, to change as you like.</p>}
        <Button onClick={() => askSkill({ what: "write", start: draftOf(ready) })}>Change it first</Button>
        <Button tone={there(ready) ? "secondary" : "primary"} icon={there(ready) ? "check" : undefined} disabled={saving || there(ready)} onClick={() => void add(ready.id)}>
          {there(ready) ? "Added" : "Add"}
        </Button>
      </footer>
    </div>
  );
}
