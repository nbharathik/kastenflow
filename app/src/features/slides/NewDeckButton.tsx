import { useRef, useState } from "react";

import { Menu } from "../../shell/Menu";
import { Icon, type IconName } from "../../ui/Icon";
import { Words } from "../../ui/Words";
import { writeTalk } from "../talk/state";
import { useImport } from "./ImportButton";
import { startDeck } from "./make-deck";
import { startFromOutline } from "./start-from";

const SIZE = { w: 960, h: 540 };
const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/**
 * "New deck": every way to start one, in one menu. A blank deck and one from an outline are made at once and take their name from their
 * first title; the designs and the pages open the New deck window.
 */
export function NewDeckButton({ onDesigns, onPages }: { onDesigns(): void; onPages(): void }) {
  const { busy, choose, field } = useImport({ project: null });
  const [making, setMaking] = useState(false);
  // Two quick presses make one deck.
  const running = useRef(false);
  const make = async (job: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setMaking(true);
    try {
      await job();
    } finally {
      running.current = false;
      setMaking(false);
    }
  };
  return (
    <>
      <Menu
        label="New deck"
        buttonClass="ui-btn is-primary"
        items={[
          { label: "Blank deck", icon: icon("plus"), disabled: making, onSelect: () => void make(() => startDeck({ template: "Light", examples: false, size: SIZE })) },
          { label: "From a design…", icon: icon("template"), hint: "C", onSelect: onDesigns },
          { label: "From a page…", icon: icon("page"), onSelect: onPages },
          { label: "Write a talk", icon: icon("compose"), disabled: making, onSelect: () => void make(writeTalk) },
          { label: "From an outline", icon: icon("list"), disabled: making, onSelect: () => void make(startFromOutline) },
          "divider",
          { label: "Import PowerPoint…", icon: icon("import"), disabled: busy, onSelect: choose },
        ]}
      >
        <Icon name="plus" className="size-4" />
        <Words room="Importing…">{busy ? "Importing…" : "New deck"}</Words>
        <Icon name="chevron-down" className="size-3.5" />
      </Menu>
      {field}
    </>
  );
}
