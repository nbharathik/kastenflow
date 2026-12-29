import "./inputs.css";

import { memo } from "react";

import { Menu } from "../../../../shell/Menu";
import { Icon } from "../../../../ui/Icon";
import { Segmented } from "../../../../ui/Segmented";
import { pickedOf } from "../../model/results";
import { all, optionOf, pick } from "../../model/table";
import { useWidget, type PartProps } from "../host";

/** Whether the options can stand side by side: a few short words. */
export const fitsButtons = (labels: readonly string[]): boolean => labels.length <= 4 && labels.every((label) => label.length <= 14) && labels.join("").length <= 32;

/** One of a few: buttons side by side, or a menu. */
export const ChoicePart = memo(function ChoicePart({ part }: PartProps) {
  const { host } = useWidget();
  const labels = [...new Set(all(part, "option").map((line) => optionOf(line).label))];
  // None until one is picked, as in the sums.
  const picked = pickedOf(part)?.label ?? "";
  const as = pick(part, "as") ?? (fitsButtons(labels) ? "buttons" : "menu");
  const name = part.title || "Choice";
  const choose = (label: string) => {
    if (label !== picked) host.change(part.path, { value: label });
  };

  return (
    <div className="kasten-w-row is-control">
      {part.title && <span className="kasten-w-label">{part.title}</span>}
      {labels.length === 0 ? (
        <span className="kasten-w-small">No options yet</span>
      ) : (
        <fieldset disabled={!host.editable} className="kasten-w-choice">
          {as === "buttons" ? (
            <Segmented radio label={name} value={picked} choices={labels.map((label) => ({ value: label, label }))} onChange={choose} />
          ) : (
            <Menu label={`${name}: ${picked || "nothing picked"}`} items={labels.map((label) => ({ label, checked: label === picked, onSelect: () => choose(label) }))} buttonClass="ui-btn kasten-w-pick">
              <span className="truncate">{picked || "Pick one"}</span>
              <Icon name="chevron-down" className="size-3.5 text-muted" />
            </Menu>
          )}
        </fieldset>
      )}
    </div>
  );
});
