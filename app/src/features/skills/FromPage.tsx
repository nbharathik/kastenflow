// A skill from a page there is: pick it, read it, and use it where it stands.

import { useEffect, useMemo, useState } from "react";

import { Button } from "../../ui/Button";
import { said } from "../../lib/said";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { usePageAsSkill } from "./changes";
import { isSkill } from "./model";
import { sourcesFor } from "./pages";
import { SkillText } from "./SkillText";
import { SourceList } from "./SourceList";

export function FromPage({ onDone }: { onDone: () => void }) {
  const notes = useWorkspace((s) => s.notes);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState<{ path: string; body: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const sources = useMemo(() => sourcesFor(notes.filter((n) => !isSkill(n)), [], query), [notes, query]);
  const note = picked ? noteAt(notes, picked) : undefined;
  useEffect(() => {
    if (!picked) return;
    let here = true;
    useWorkspace
      .getState()
      .client?.read(picked)
      .then((file) => here && setText({ path: picked, body: splitFrontmatter(file.text).body }))
      .catch(said("Could not read the page"));
    return () => {
      here = false;
    };
  }, [picked]);
  const use = async () => {
    if (!note || saving) return;
    setSaving(true);
    const done = await usePageAsSkill(note);
    setSaving(false);
    if (done) onDone();
  };
  return (
    <div className="kasten-skill-way">
      <div className="kasten-skill-two">
        <SourceList label="Pages" find="Find a page" sources={sources} query={query} onQuery={setQuery} picked={useMemo(() => new Set(picked ? [picked] : []), [picked])} onPick={setPicked} />
        {/* The page read before stays until the next one is there. */}
        <SkillText label="The page" title={text ? (noteAt(notes, text.path)?.title ?? "") : ""} body={text?.body ?? ""} empty={text ? "This page is empty." : "Pick a page that says how you want something done."} />
      </div>
      <footer>
        <p className="is-note">The page stays where it is. You can stop using it as a skill at any time.</p>
        <Button tone="primary" disabled={!note || saving} onClick={() => void use()}>
          Use this page as a skill
        </Button>
      </footer>
    </div>
  );
}
