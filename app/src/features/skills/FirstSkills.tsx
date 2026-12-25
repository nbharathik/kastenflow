// The view while there are no skills: what they are in one line, the button
// to make one, and a few that are ready.

import { useState } from "react";

import { Button } from "../../ui/Button";
import { Row } from "../../ui/Row";
import { useWorkspace } from "../workspace/store";
import { FIRST, READY } from "./ready";
import { addReady } from "./ReadySkills";
import { askSkill } from "./request";

const read = (id: string) => askSkill({ what: "ready", id });

export function FirstSkills() {
  const [adding, setAdding] = useState<string | null>(null);
  const add = async (id: string) => {
    if (adding) return;
    setAdding(id);
    const problem = await addReady(READY.find((r) => r.id === id)!);
    setAdding(null);
    if (problem) useWorkspace.getState().toast(`Could not add it: ${problem}`, "failed");
  };
  return (
    <section className="kasten-skills-first">
      <h2>Tell your AI once</h2>
      <p>A skill is a page that says how you want something done. Your AI reads it whenever it fits.</p>
      <Button tone="primary" icon="plus" onClick={() => askSkill({ what: "write" })}>
        New skill
      </Button>
      <h3>Ready to add</h3>
      {FIRST.map((id) => READY.find((r) => r.id === id)!).map((r) => (
        <Row
          key={r.id}
          id={r.id}
          title={r.title}
          detail={r.when}
          onOpen={read}
          actions={
            <Button size="sm" disabled={adding !== null} aria-label={`Add ${r.title}`} onClick={() => void add(r.id)}>
              Add
            </Button>
          }
        />
      ))}
      <Button tone="quiet" onClick={() => askSkill({ what: "ready" })}>
        See all {READY.length}
      </Button>
    </section>
  );
}
