import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useEffect, useMemo, useState } from "react";

import { deckAfter, lookOperations, projectKit } from "../brand/project-look.ts";
import { withoutFollowing } from "../brand/following.ts";
import { readDeck } from "../dialogs/import-layouts.ts";
import type { DialogProps } from "../dialogs/types.ts";
import { SlideThumb, useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { stopAt, walkOptions } from "../panels/format/roving.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { useEditor } from "../useEditor.ts";
import { DeckPreview } from "./DeckPreview.tsx";
import { type LookOperations, templateOperations } from "./ops.ts";
import "./layouts.css";

/** A look that can be taken: the project's, a template of the person's, or any other deck of the host. */
interface Offered {
  key: string;
  group: "Project" | "Your templates" | "Your decks";
  title: string;
  /** What there is to read it from; a project's look is at hand. */
  read(): Promise<Taken>;
}

interface Taken {
  deck: Deck | null;
  size: { w: number; h: number };
  operations(resize: boolean): LookOperations;
}

const ofDeck = (text: string): Taken => {
  const deck = readDeck(text);
  const { size } = deck;
  // The other deck may follow a project's look; that is not part of how it looks.
  return { deck, size, operations: (resize) => templateOperations({ theme: withoutFollowing(deck.theme), size }, resize) };
};

/** What the host has to offer. A list that cannot be read is left out: the others still serve. */
async function offers(session: EditorSession): Promise<Offered[]> {
  const { templates, decks, deckPath, brand } = session.host;
  const [kit, mine, others] = await Promise.all([projectKit(session).catch(() => null), templates?.list().catch(() => []) ?? [], decks?.list().catch(() => []) ?? []]);
  const look = kit?.look;
  return [
    ...(kit && look ? [{ key: "project", group: "Project" as const, title: `The look of ${brand?.project}`, read: async () => ({ deck: null, size: look.size, operations: () => lookOperations(kit) }) }] : []),
    ...mine.map((info) => ({ key: `template:${info.id}`, group: "Your templates" as const, title: info.title, read: async () => ofDeck(await templates!.read(info.id)) })),
    ...others.filter((info) => info.id !== deckPath).map((info) => ({ key: `deck:${info.id}`, group: "Your decks" as const, title: info.title, read: async () => ofDeck(await decks!.read(info.id)) })),
  ];
}

const shape = (size: { w: number; h: number }) => `${Math.round(size.w)} by ${Math.round(size.h)}`;

/**
 * Makes this deck look like another: a template, any other deck, or the look the project chose. Every slide is shown as it is and as it
 * would be, and nothing changes until it is applied. Every slide keeps its words and everything on it; it is one step of undo. A look made
 * for another shape of slide is fitted to this deck's, unless you ask for the deck to take its shape too.
 */
export function ApplyTemplateDialog({ session, onClose }: DialogProps): JSX.Element {
  const { deck } = useEditor(session);
  const imageUrl = useImageUrl(session);
  const [items, setItems] = useState<Offered[] | null>(null);
  const [find, setFind] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [taken, setTaken] = useState<{ key: string; look: Taken | null } | null>(null);
  const [resize, setResize] = useState(false);

  useEffect(() => {
    let live = true;
    void offers(session).then((found) => live && setItems(found));
    return () => {
      live = false;
    };
  }, [session]);

  const picked = items?.find((item) => item.key === chosen);
  useEffect(() => {
    if (!picked) return;
    let live = true;
    picked.read().then(
      (look) => live && setTaken({ key: picked.key, look }),
      () => live && setTaken({ key: picked.key, look: null }),
    );
    return () => {
      live = false;
    };
  }, [picked]);

  const look = taken && taken.key === chosen ? taken.look : null;
  const operations = useMemo(() => look?.operations(resize) ?? null, [look, resize]);
  // Worked out on a copy of the deck, so what is shown is what applying does.
  const after = useMemo(() => (operations ? deckAfter(session, operations) : null), [session, operations, deck]);
  const failed = taken !== null && taken.key === chosen && (taken.look === null || after === null);
  const differs = look !== null && chosen !== "project" && (look.size.w !== deck.size.w || look.size.h !== deck.size.h);

  const apply = () => {
    if (!operations || !after || session.run(() => session.core.applyBatch(operations)) === undefined) return;
    session.host.notify?.(`This deck now looks like “${picked?.title}”. Your slides keep their words.`);
    onClose();
  };

  const wanted = find.trim().toLowerCase();
  const shown = (items ?? []).filter((item) => wanted === "" || item.title.toLowerCase().includes(wanted));
  const at = shown.findIndex((item) => item.key === chosen);
  const sample = look?.deck?.slides[0];

  return (
    <Dialog
      title="Make this deck look like another"
      width={980}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary disabled={!after} onClick={apply}>
            Apply to this deck
          </TextButton>
        </>
      }
    >
      <div className="ks-dp-split is-pick">
        <div className="ks-dp-side">
          <input className="ks-input ks-tm-find" type="search" aria-label="Find a deck" placeholder="Find a deck" value={find} onChange={(event) => setFind(event.target.value)} />
          {items === null ? <p className="ks-tm-empty">Looking for your decks…</p> : null}
          {items !== null && shown.length === 0 ? <p className="ks-tm-empty">{items.length === 0 ? "There is no other deck or template yet." : "No deck has that name."}</p> : null}
          {shown.length > 0 ? (
            <div className="ks-tm-list" role="listbox" aria-label="Decks and templates" onKeyDown={(event) => walkOptions(event, 1)}>
              {shown.map((item, i) => (
                <div key={item.key} role="presentation">
                  {item.group !== shown[i - 1]?.group ? (
                    <h3 className="ks-dg-heading" aria-hidden="true">
                      {item.group}
                    </h3>
                  ) : null}
                  <button type="button" role="option" aria-selected={item.key === chosen} tabIndex={stopAt(i, at)} className={`ks-btn ks-tm-row${item.key === chosen ? " is-on" : ""}`} onClick={() => setChosen(item.key)}>
                    {item.title}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          {after ? (
            <DeckPreview deck={after} before={deck} label="Each slide before and after" imageUrl={imageUrl} />
          ) : (
            <p className="ks-tm-empty" role="status">
              {failed ? "That deck could not be read, so its look cannot be used." : chosen ? "Drawing your slides in that look…" : "Choose a deck to see your slides in its look."}
            </p>
          )}
          {after && look?.deck && sample ? (
            <div className="ks-tm-source">
              <SlideThumb deck={look.deck} slide={sample} number={1} count={look.deck.slides.length} width={96} imageUrl={imageUrl} />
              <span className="ks-tm-meta">The first slide of “{picked?.title}”</span>
            </div>
          ) : null}
          {after && differs && look ? (
            <label className="ks-toggle">
              <input type="checkbox" checked={resize} onChange={(event) => setResize(event.target.checked)} />
              <span>
                Make the slides {shape(look.size)} too (now {shape(deck.size)})
              </span>
            </label>
          ) : null}
        </div>
      </div>
      <p className="ks-ls-hint">Your slides keep their words and everything on them. Layouts you made stay, after the new ones.</p>
    </Dialog>
  );
}
