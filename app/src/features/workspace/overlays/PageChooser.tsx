import { useMemo, useState } from "react";

import { useWorkspace } from "../store";
import { ChooseList } from "./ChooseList";
import { usePageChoice, type PageQuestion } from "./page-choice";
import { pageRows } from "./page-rows";

/** Choosing a page of the vault, for whoever asked (page-choice.ts). */
export default function PageChooser() {
  const question = usePageChoice((s) => s.question);
  return question && <Chooser question={question} />;
}

function Chooser({ question }: { question: PageQuestion }) {
  const notes = useWorkspace((s) => s.notes);
  const recent = useWorkspace((s) => s.recent);
  const [query, setQuery] = useState("");
  const rows = useMemo(() => pageRows(notes, recent, query, question), [notes, recent, query, question]);
  const { answer } = usePageChoice.getState();
  return (
    <ChooseList
      label={question.label}
      listLabel="Pages"
      placeholder={question.placeholder}
      query={query}
      onQuery={setQuery}
      rows={rows}
      note={rows.length === 0 ? (query.trim() ? "No page matches." : "No other pages yet.") : null}
      onPick={(row) => answer(row.answer)}
      onClose={() => answer(null)}
    />
  );
}
