// The bar at the foot of a page that something is suggested for: whose changes
// they are and how many, the way from one to the next, and Keep all and Undo
// all. The changes themselves are drawn in the page (use-suggestions.ts).

import "../../ui/bars.css";
import "./suggestions.css";

import { useRef, type CSSProperties, type RefObject } from "react";

import { said } from "../../lib/said";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Menu } from "../../shell/Menu";
import { openAgentSettings } from "../agents/panel/state";
import { ChangeSteps } from "../changes/ChangeSteps";
import type { PageEditorHandle } from "../pages/editor/page-handle";
import { clientHue, count } from "../review/words";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { useWorkspace } from "../workspace/store";
import { askAgain, askToChange } from "./ask";
import { nameOf } from "./names";
import { hideSuggestions } from "./store";
import { useSuggestions } from "./use-suggestions";
import { WishPopup } from "./WishPopup";

interface Props {
  path: string;
  editor: RefObject<PageEditorHandle | null>;
  /** Counts the page's editors: another number is another editor. */
  ready: number;
  typed: BodyStore;
}

export default function SuggestionBar({ path, editor, ready, typed }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const { shown, turns, turn, nextTurn, current, step, everything, wish, closeWish } = useSuggestions({ path, editor, ready, typed, bar: root });
  if (!shown) return null;
  const { from, order, apart } = shown;
  const clients = [...new Set(from.map(({ one }) => one.client))];
  const who = clients.length > 1 ? `${clients.length} agents` : nameOf(clients[0]!);
  const old = from.find(({ one, fit }) => fit.apart > 0 && one.client !== "outside");
  const items = [
    ...(turns > 1 ? [{ label: "Show the next agent's changes", onSelect: nextTurn }] : []),
    { label: "Open in Review", onSelect: () => useWorkspace.getState().go({ view: "review" }) },
    { label: "Hide for now", onSelect: () => hideSuggestions(from.map(({ one }) => one.id)) },
    { label: "Agent settings", onSelect: () => openAgentSettings(clients.length === 1 && clients[0] !== "outside" ? clients[0] : null) },
  ];
  return (
    <div className="ui-pickbar-place is-foot sg-place">
      <div ref={root} className="ui-pickbar sg-bar" role="region" aria-label="Suggested changes">
        <span className="sg-who" role="status">
          <span className="sg-dots" aria-hidden="true">
            {clients.map((client) => (
              <i key={client} style={{ "--kr-hue": clientHue(client) } as CSSProperties} />
            ))}
          </span>
          <span className="sg-words">
            <b>{who}</b>
            {turns > 1 && `, ${turn + 1} of ${turns}`}
            <span className="sr-only">{` ${clients.length > 1 ? "suggest" : "suggests"} ${count(order.length, "change")}`}</span>
          </span>
        </span>
        {apart > 0 && (
          <span className="sg-apart">
            {count(apart, "change")} no longer {apart === 1 ? "fits" : "fit"}
            {old && (
              <Button size="sm" tone="quiet" onClick={() => void askAgain(old.one, old.fit.apart).catch(said("Could not ask again"))}>
                Ask again
              </Button>
            )}
          </span>
        )}
        {order.length > 0 && <ChangeSteps count={order.length} current={current} onNext={() => step(1)} onPrevious={() => step(-1)} />}
        <Button size="sm" tone="quiet" onClick={() => everything("undo")}>
          Undo all
        </Button>
        {order.length > 0 && (
          <Button size="sm" onClick={() => everything("keep")}>
            Keep all
          </Button>
        )}
        <Menu label="More" items={items} buttonClass="ui-icon-btn is-sm">
          <Icon name="more" className="size-[15px]" />
        </Menu>
      </div>
      {wish && <WishPopup anchor={wish.anchor} name={nameOf(wish.one.client)} onClose={closeWish} onSend={(words) => (closeWish(), void askToChange(wish.one, wish.picked, words).catch(said("Could not ask for it")))} />}
    </div>
  );
}
