import { Menu } from "../../shell/Menu";
import { Icon, type IconName } from "../../ui/Icon";
import { Words } from "../../ui/Words";
import { startDeck } from "./make-deck";
import { PLAIN } from "./start-kept";
import { useStartWays } from "./start-ways";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/**
 * "New deck": every way to start one, in one menu. A blank deck and one from an outline are made at once and take their name from their
 * first title; the designs and the pages open the New deck window.
 */
export function NewDeckButton({ onDesigns, onPages }: { onDesigns(): void; onPages(): void }) {
  const { making, importing, make, talk, outline, powerpoint, field } = useStartWays();
  return (
    <>
      <Menu
        label="New deck"
        buttonClass="ui-btn is-primary"
        items={[
          { label: "Blank deck", icon: icon("plus"), disabled: making, onSelect: () => make(() => startDeck({ template: PLAIN, examples: false })) },
          { label: "From a design…", icon: icon("template"), hint: "C", onSelect: onDesigns },
          { label: "From a page…", icon: icon("page"), onSelect: onPages },
          { label: "Write a talk", icon: icon("compose"), disabled: making, onSelect: talk },
          { label: "From an outline", icon: icon("list"), disabled: making, onSelect: outline },
          "divider",
          { label: "Import PowerPoint…", icon: icon("import"), disabled: importing, onSelect: powerpoint },
        ]}
      >
        <Icon name="plus" className="size-4" />
        <Words room="Importing…">{importing ? "Importing…" : "New deck"}</Words>
        <Icon name="chevron-down" className="size-3.5" />
      </Menu>
      {field}
    </>
  );
}
