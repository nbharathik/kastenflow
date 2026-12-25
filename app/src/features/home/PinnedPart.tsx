// Home's Pinned: what the person chose to show here ("Show on Home" in the
// menu of a page, a whiteboard, a deck), in their own order, and the
// collections they pinned.

import { useMemo, useRef } from "react";

import { useFlip } from "../../lib/flip";
import { openMenuHandlers } from "../../shell/open-menu";
import { IconButton } from "../../ui/Button";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { PinnedSlot } from "../collections/PinnedSlot";
import { howFrom, useWorkspace } from "../workspace/store";
import { cardOf } from "./go-on/model";
import { movePin, useHomePins } from "./home-pins";
import { Section } from "./Section";
import { setOnHome } from "./show-on-home";
import { useThings } from "./use-things";

export function PinnedPart() {
  return (
    <>
      <Pins />
      <PinnedSlot scope={{ kind: "home" }} />
    </>
  );
}

function Pins() {
  const paths = useHomePins((s) => s.paths);
  const things = useThings();
  const cards = useMemo(() => paths.flatMap((path) => cardOf({ path, at: null }, { ...things, slideOf: () => null, pageOf: () => null }) ?? []), [paths, things]);
  const box = useRef<HTMLUListElement>(null);
  useFlip(box, cards.map((card) => card.path).join("\n"));
  if (cards.length === 0) return null;
  return (
    <Section name="Pinned">
      <ul ref={box} className="kasten-part-rows">
        {cards.map(({ path, title, icon }) => (
          <li key={path} data-flip={path} data-rove-row="" className="kasten-part-line">
            <button
              type="button"
              data-rove=""
              className="kasten-part-row"
              onClick={(event) => useWorkspace.getState().openPath(path, howFrom(event))}
              onKeyDown={(event) => {
                if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) movePin(path, event.key === "ArrowUp" ? -1 : 1);
                else if (event.key === "Delete" || event.key === "Backspace") setOnHome(path, title, false);
                else return;
                event.preventDefault();
              }}
              {...openMenuHandlers(path)}
            >
              <IconOrEmoji icon={icon} />
              <span className="kasten-part-row-text">{title}</span>
            </button>
            <span className="kasten-part-tools">
              <IconButton icon="pin-off" size="sm" label={`Take ${title} off Home`} onClick={() => setOnHome(path, title, false)} />
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
