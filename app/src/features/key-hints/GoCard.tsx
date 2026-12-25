// The letters that follow G, at the foot of the window. It takes no focus: the
// next key is the answer wherever the focus is.

import "./key-hints.css";

import { useEffect, useRef } from "react";

import { say } from "../../lib/say";
import { boxOf } from "../browser/bounds";
import { useOccludes } from "../browser/occlusion";
import { commandLabel } from "../shortcuts/catalog";
import { GO_KEYS, viewName } from "../shortcuts/go-keys";
import { writtenKey } from "../shortcuts/store";

export function GoCard() {
  const box = useRef<HTMLDivElement>(null);
  useOccludes(true, () => (box.current ? boxOf(box.current.getBoundingClientRect()) : null));
  const rows = Object.entries(GO_KEYS).map(([letter, id]) => ({ letter, name: viewName(commandLabel(id)) }));
  const words = rows.map(({ letter, name }) => `${letter}, ${name}`).join("; ");
  const letters = writtenKey("letters");
  useEffect(() => {
    say(`Go to: ${words}`, { about: "go" });
  }, [words]);
  return (
    <div ref={box} role="group" aria-label="Go to: press a letter" className="kasten-go">
      <p>Go to</p>
      <dl>
        {rows.map(({ letter, name }) => (
          <div key={letter}>
            <dt>
              <kbd className="ui-kbd">{letter}</kbd>
            </dt>
            <dd>{name}</dd>
          </div>
        ))}
      </dl>
      {letters && (
        <p>
          <kbd className="ui-kbd">{letters}</kbd> puts letters on everything else
        </p>
      )}
    </div>
  );
}
