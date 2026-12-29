import "./belongs.css";

import { useRef, useState, type RefObject } from "react";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { Menu } from "../../shell/Menu";
import { openMenuHandlers } from "../../shell/open-menu";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { iconOf, titleOf } from "../workspace/names";
import { howFromPage } from "../workspace/open-how";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { useWorkspace } from "../workspace/store";
import { listed, pairOf, type Offer } from "./belongs";
import { linkHere, turnDown, turnOff } from "./belongs-actions";
import { useTurnedDown } from "./turned-down";
import { useOffers } from "./use-offers";

interface BelongsHereProps {
  note: NoteMeta;
  client: VaultClient;
  /** The text as it is being written. */
  body: BodyStore;
  /** The page's text column. */
  root: RefObject<HTMLElement | null>;
}

/** Under a page's text: at most three pages that share its telling words and
 * are not linked yet, in one quiet line. It stands in the empty room below the
 * text, so nothing moves when it comes or goes. */
export function BelongsHere({ note, client, body, root }: BelongsHereProps) {
  const line = useRef<HTMLElement>(null);
  const over = useRef(false);
  /** Under the pointer, with the focus or with its menu open, it stays as it is. */
  const held = () => over.current || Boolean(line.current?.contains(document.activeElement) || line.current?.querySelector('[aria-expanded="true"]'));
  const offers = useOffers({ client, note, body, root, held });
  /** The ones just linked, which go at once; what is written is looked at once the page is quiet. */
  const [linked, setLinked] = useState<ReadonlySet<string>>(() => new Set());
  const turnedDown = useTurnedDown((s) => s.pairs);
  const mark = (path: string, on: boolean) =>
    setLinked((was) => {
      const next = new Set(was);
      if (on) next.add(path);
      else next.delete(path);
      return next;
    });

  const left = offers.filter((offer) => !linked.has(offer.note.path) && !turnedDown.has(pairOf(note, offer.note)));
  if (left.length === 0) {
    // Gone from under the pointer, it says nothing of leaving.
    over.current = false;
    return null;
  }

  /** The button pressed goes: whoever uses the keyboard goes on from the next page offered, or from the page's foot. */
  const passFocus = (from: HTMLElement) => {
    if (!line.current?.contains(document.activeElement)) return;
    const chip = from.closest("li");
    const next = (chip?.nextElementSibling ?? chip?.previousElementSibling)?.querySelector("button");
    (next ?? line.current.closest(".kasten-page")?.querySelector<HTMLElement>(".kasten-page-footer button"))?.focus();
  };
  const link = (offer: Offer, button: HTMLElement) => {
    passFocus(button);
    mark(offer.note.path, true);
    void linkHere(note, offer.note, () => mark(offer.note.path, false)).then((worked) => worked || mark(offer.note.path, false));
  };

  return (
    <div className="kasten-belongs">
      <section ref={line} className="kasten-belongs-line" aria-label="Pages that may belong here" onPointerEnter={() => (over.current = true)} onPointerLeave={() => (over.current = false)}>
        <span className="kasten-belongs-label">May belong here:</span>
        <ul>
          {left.map((offer) => {
            const title = titleOf(offer.note);
            return (
              <li key={offer.note.path}>
                <button
                  type="button"
                  className="kasten-belongs-open"
                  title={`${title}: shares ${listed(offer.shared)}`}
                  onClick={(e) => useWorkspace.getState().openPath(offer.note.path, howFromPage(e, note.path))}
                  {...openMenuHandlers(offer.note.path)}
                >
                  <IconOrEmoji icon={iconOf(offer.note)} /> <span>{title}</span>
                </button>
                {!note.locked && (
                  <button type="button" className="kasten-belongs-act" aria-label={`Link ${title}`} title="Link it here, under Related" onClick={(e) => link(offer, e.currentTarget)}>
                    Link
                  </button>
                )}
                <button
                  type="button"
                  className="kasten-belongs-act"
                  aria-label={`Not this one: ${title}`}
                  title="Not this one"
                  onClick={(e) => {
                    passFocus(e.currentTarget);
                    turnDown(note, offer.note);
                  }}
                >
                  <Icon name="close" className="size-3" />
                </button>
              </li>
            );
          })}
        </ul>
        <Menu label="More about these pages" buttonClass="kasten-belongs-act" items={[{ label: "Turn off", onSelect: turnOff }]}>
          <Icon name="more" className="size-3.5" />
        </Menu>
      </section>
    </div>
  );
}
