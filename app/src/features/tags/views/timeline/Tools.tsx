// What stands over every timeline: a screenful back and on with Today between
// them, as over the calendar, and the scale.

import type { ReactNode } from "react";

import { Menu } from "../../../../shell/Menu";
import { Button, IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { Segmented } from "../../../../ui/Segmented";
import { SCALES, SCALE_LABELS, type Scale } from "./layout";

interface Props {
  scale: Scale;
  onScale(scale: Scale): void;
  onStep(way: 1 | -1): void;
  onToday(): void;
  /** At the left end. */
  children?: ReactNode;
}

export function Tools({ scale, onScale, onStep, onToday, children }: Props) {
  return (
    <div className="kasten-tl-tools">
      {children}
      <div className="kasten-tl-switches">
        <IconButton icon="chevron-left" label="Earlier" onClick={() => onStep(-1)} />
        <Button tone="quiet" onClick={onToday}>
          Today
        </Button>
        <IconButton icon="chevron" label="Later" onClick={() => onStep(1)} />
        {/* One of the two is in sight: side by side, or one button where it is narrow. */}
        <Segmented label="Scale" value={scale} choices={SCALES.map((s) => ({ value: s, label: SCALE_LABELS[s] }))} onChange={onScale} />
        <Menu label={`Scale: ${SCALE_LABELS[scale]}`} buttonClass="ui-btn is-quiet kasten-tl-scales" items={SCALES.map((s) => ({ label: SCALE_LABELS[s], checked: s === scale, onSelect: () => onScale(s) }))}>
          {SCALE_LABELS[scale]}
          <Icon name="chevron-down" className="size-3.5" />
        </Menu>
      </div>
    </div>
  );
}
