// A style from examples: pick pages or decks, the assistant writes down what
// they share, and that goes into the form to be read and changed. Nothing is
// a skill before the person adds it there.

import { useEffect, useMemo, useState } from "react";

import { Button } from "../../ui/Button";
import { useGone } from "../../lib/use-kept";
import { openProviders } from "../chat/actions";
import { modelFor } from "../chat/prefs";
import { useChat } from "../chat/store";
import { useAnswer } from "../pages/editor/ai/useAnswer";
import { useDecks } from "../slides/store";
import { useWorkspace } from "../workspace/store";
import { examplesText, INSTRUCTION, MOST_EXAMPLES } from "./examples";
import { skillsOf, freeTitle } from "./model";
import { sourcesFor, type Source } from "./pages";
import { askSkill } from "./request";
import { SkillText } from "./SkillText";
import { SourceList } from "./SourceList";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function FromExamples() {
  const notes = useWorkspace((s) => s.notes);
  const decks = useDecks((s) => s.list);
  const providers = useChat((s) => s.providers);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const answer = useAnswer("asking");
  const model = modelFor({ provider: null, model: null }, providers);
  const sources = useMemo(() => sourcesFor(notes, decks, query, picked), [notes, decks, query, picked]);
  const writing = answer.phase === "writing";

  useEffect(() => {
    if (useChat.getState().providers === null) void useChat.getState().loadProviders();
    void useDecks.getState().load();
  }, []);
  // Leaving stops what is being written.
  useGone(answer.abandon);

  const pick = (path: string) => {
    setProblem(null);
    const next = new Set(picked);
    if (!next.delete(path)) {
      if (next.size >= MOST_EXAMPLES) return setProblem(`${MOST_EXAMPLES} examples are enough. Let go of one first.`);
      next.add(path);
    }
    setPicked(next);
  };
  const ask = async () => {
    const { client } = useWorkspace.getState();
    if (!client || !model || picked.size === 0) return;
    setProblem(null);
    const chosen = sources.filter((s) => picked.has(s.path));
    try {
      const examples = await Promise.all(chosen.map(async (source: Source) => ({ source, text: (await (source.kind === "deck" ? client.deck(source.path) : client.read(source.path))).text })));
      const selection = examplesText(examples);
      await answer.start((id, onText) => useChat.getState().ensure().write({ id, provider: model.provider, model: model.model, action: "ask", instruction: INSTRUCTION, title: "A style from examples", from: chosen.map((s) => s.path), selection, before: "", after: "" }, onText));
    } catch (err) {
      setProblem(`An example could not be read: ${message(err)}`);
    }
  };
  const take = () => {
    const chosen = sources.filter((s) => picked.has(s.path));
    const slides = chosen.length > 0 && chosen.every((s) => s.kind === "deck");
    askSkill({
      what: "write",
      start: {
        title: freeTitle(slides ? "How my slides look" : "How I write", skillsOf(useWorkspace.getState().notes)),
        kind: "style",
        for: [slides ? "slides" : "pages"],
        when: slides ? "Whenever you make or change slides for me" : "Whenever you write text for me",
        body: answer.text,
      },
    });
  };
  const wrong = problem ?? answer.error;
  // Undefined while the list of providers is still being read: that is not "none".
  const none = providers !== null && !model;
  return (
    <div className="kasten-skill-way">
      <div className="kasten-skill-two">
        <SourceList label="Pages and decks" find="Find a page or a deck" sources={sources} query={query} onQuery={setQuery} picked={picked} onPick={pick} />
        <SkillText label="The style" title="" body={answer.text} empty={none ? "This needs an AI. Add one in Settings, and it can write down what your examples have in common." : writing ? "Reading your examples…" : "Pick two or three pages or decks you like. Your AI writes down what they have in common, and you change it before it is added."} />
      </div>
      <footer>
        {wrong ? <p role="alert">{wrong}</p> : <p className="is-note">{none ? "No AI is set up yet." : model ? `The text of what you pick goes to ${model.provider}.` : ""}</p>}
        {none ? (
          <Button tone="primary" onClick={() => openProviders()}>
            Set up AI
          </Button>
        ) : writing ? (
          <Button icon="stop" onClick={answer.stop}>
            Stop
          </Button>
        ) : (
          <>
            <Button icon="sparkle" tone={answer.text ? "secondary" : "primary"} disabled={picked.size === 0 || !model} onClick={() => void ask()}>
              {answer.text ? "Write it again" : "Write the style down"}
            </Button>
            {answer.text && (
              <Button tone="primary" onClick={take}>
                Read and change it
              </Button>
            )}
          </>
        )}
      </footer>
    </div>
  );
}
