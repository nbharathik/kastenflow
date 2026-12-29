// A skill as it reads: its name, when to use it, and its text.

import { Markdown } from "../chat/markdown/Markdown";
import { useWorkspace } from "../workspace/store";

const openTitle = (title: string) => {
  const { notes, openPath } = useWorkspace.getState();
  const note = notes.find((n) => n.title.toLowerCase() === title.toLowerCase());
  if (note) openPath(note.path, "tab");
};

export function SkillText({ label, title, when, body, empty }: { label: string; title: string; when?: string; body: string; empty?: string }) {
  return (
    <section aria-label={label} className="kasten-skill-read" tabIndex={0}>
      {title && <h3>{title}</h3>}
      {when && <p className="is-when">{when}</p>}
      {body.trim() ? <Markdown text={body} onOpenTitle={openTitle} /> : empty && <p className="is-empty">{empty}</p>}
    </section>
  );
}
