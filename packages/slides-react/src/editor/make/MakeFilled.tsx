import type { Element } from "@kasten-slides/wasm";
import type { ComponentType, JSX } from "react";

import { renderMath } from "../../render/math.ts";
import { compositeSpec, newComposite } from "../composite-kinds.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { insertPlaced, placeHow } from "../insert-composite.ts";
import { CardsSection } from "../panels/format/composites/CardsSection.tsx";
import { ChatSection } from "../panels/format/composites/ChatSection.tsx";
import { CodeSection } from "../panels/format/composites/CodeSection.tsx";
import { MathSection } from "../panels/format/composites/MathSection.tsx";
import { QrSection } from "../panels/format/composites/QrSection.tsx";
import { TimerSection } from "../panels/format/composites/TimerSection.tsx";
import { TokenProbsSection } from "../panels/format/composites/TokenProbsSection.tsx";
import type { SectionProps } from "../panels/format/types.ts";
import type { EditorSession } from "../session/session.ts";
import { slideLink } from "../slide-link.ts";
import { useEditor } from "../useEditor.ts";
import { type Draft, madeIn, openDraft, takenFrom, useDraft } from "./draft.ts";
import { FORMULAS, formulaOf, withFormula } from "./formulas.ts";
import type { FilledKind } from "./kinds.ts";
import { MakeWindow } from "./MakeWindow.tsx";
import { Preview } from "./Preview.tsx";
import { standing } from "./standing.ts";
import { Tiles } from "./Tiles.tsx";

/** What each is called in the window's title, and the settings it is filled in with: the same as in the format options. */
const KINDS: Readonly<Record<FilledKind, { title: string; Settings: ComponentType<SectionProps & { link?: string | undefined }> }>> = {
  code: { title: "Insert code", Settings: CodeSection },
  math: { title: "Insert a formula", Settings: MathSection },
  chat: { title: "Insert a conversation", Settings: ChatSection },
  "token-probs": { title: "Insert token probabilities", Settings: TokenProbsSection },
  "card-grid": { title: "Insert cards", Settings: CardsSection },
  timer: { title: "Insert a timer", Settings: TimerSection },
  qr: { title: "Insert a QR code", Settings: QrSection },
};

/** What a new QR code holds when the slide links to nothing: an address to look at and then change. */
export const SAMPLE_QR_ADDRESS = "https://example.com";

/** Whether there is nothing in it that could be shown. */
function isBare(element: Element): boolean {
  if (element.type === "code") return element.code.trim() === "";
  if (element.type === "math") return element.latex.trim() === "";
  if (element.type === "qr") return element.data.trim() === "";
  if (element.type === "chat") return element.messages.length === 0;
  if (element.type === "card-grid") return element.cards.length === 0;
  return element.type === "token-probs" && element.next.length === 0;
}

/** Code, a formula, a conversation and the others that are made of what is written in them. */
export function MakeFilled({ session, kind, onClose }: { session: EditorSession; kind: FilledKind; onClose(): void }): JSX.Element | null {
  // A QR code starts as the address the slide links to, so that the slide can hand its page out.
  const draft = useDraft(session, () => openDraft(session, newComposite(kind, kind === "qr" ? { address: slideLink(session.slide) ?? SAMPLE_QR_ADDRESS } : {}), compositeSpec(kind).size));
  return draft && <Making session={session} draft={draft} kind={kind} onClose={onClose} />;
}

function Making({ session, draft, kind, onClose }: { session: EditorSession; draft: Draft; kind: FilledKind; onClose(): void }): JSX.Element | null {
  const { deck } = useEditor(draft.session);
  const imageUrl = useImageUrl(session);
  const made = madeIn(draft);
  if (!made) return null;
  const { title, Settings } = KINDS[kind];
  const spec = compositeSpec(kind);
  const shown = standing(session, made, spec.size, placeHow(kind));

  return (
    <MakeWindow
      title={title}
      choices={
        made.type === "math" ? (
          <Tiles
            label="Formula to start from"
            value={formulaOf(made.latex)}
            tiles={FORMULAS.map((formula) => ({ id: formula.id, label: formula.label, picture: <Formula latex={"small" in formula ? formula.small : formula.latex} /> }))}
            onPick={(id) => draft.session.elements.patch({ latex: withFormula(made.latex, id) }, [made.id])}
          />
        ) : null
      }
      preview={<Preview deck={deck} slide={{ ...draft.session.slide, elements: [shown.element] }} box={shown.box} label={`${title.replace("Insert", "").trim()}, as it will look on the slide`} imageUrl={imageUrl} />}
      blocked={isBare(made)}
      onInsert={() => {
        const element = takenFrom(draft);
        onClose();
        if (element) insertPlaced(session, element, spec.size, placeHow(kind));
      }}
      onClose={onClose}
    >
      <Settings session={draft.session} ui={draft.ui} theme={deck.theme} elements={[made]} link={slideLink(session.slide)} />
    </MakeWindow>
  );
}

/** A formula in small, as it is set on a slide. */
function Formula({ latex }: { latex: string }): JSX.Element {
  const drawn = renderMath(latex, true, "html");
  return <span className="ks-mk-formula" dangerouslySetInnerHTML={{ __html: drawn.ok ? drawn.html : "" }} />;
}
