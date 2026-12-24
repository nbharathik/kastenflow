import { useState, type ComponentProps, type ReactNode } from "react";

import { BrandMark, Working } from "../../ui/BrandMark";
import { Button, IconButton } from "../../ui/Button";
import { Disclosure } from "../../ui/Disclosure";
import { Kbd } from "../../ui/Kbd";
import { Segmented, type Choice } from "../../ui/Segmented";
import { Chip } from "../../ui/Chip";
import { DateField } from "../../ui/DateField";
import { SearchField } from "../../ui/SearchField";
import { EmptyState, ErrorState } from "../../ui/States";
import { Tabs } from "../../ui/Tabs";
import { Skeleton, Wait, type SkeletonShape } from "../../ui/Wait";
import { KitOverlays } from "./KitOverlays";
import { Section } from "./Section";
import { allOf } from "./read-tokens";

// Each list is checked against the component's own prop type: a variant added
// to the kit makes this file fail to compile until it is listed here.
type ButtonProps = ComponentProps<typeof Button>;
type IconButtonProps = ComponentProps<typeof IconButton>;
type SegmentedProps = Parameters<typeof Segmented>[0];

const TONES = allOf<NonNullable<ButtonProps["tone"]>>()(["secondary", "primary", "quiet", "danger"]);
const SIZES = allOf<NonNullable<ButtonProps["size"]>>()(["sm", "md", "lg"]);
const ICON_SIZES = allOf<NonNullable<IconButtonProps["size"]>>()(["sm", "md"]);
const SEG_SIZES = allOf<NonNullable<SegmentedProps["size"]>>()(["md", "lg"]);

const CHOICES: readonly Choice<string>[] = [
  { value: "list", label: "List", icon: "page" },
  { value: "board", label: "Board", icon: "board" },
  { value: "calendar", label: "Calendar", icon: "calendar" },
];

const SHAPES = allOf<SkeletonShape>()(["page", "deck", "board", "cards", "list", "thread"]);

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3>{title}</h3>
      <div className="design-row">{children}</div>
    </>
  );
}

export function KitSection() {
  const [seg, setSeg] = useState("list");
  const [day, setDay] = useState("2026-10-02T09:15");
  const [moving, setMoving] = useState("this-week");
  const [find, setFind] = useState("");
  const [tab, setTab] = useState("changes");
  return (
    <Section id="kit" title="Kit controls" note="The shared controls in app/src/ui, in every variant their props allow.">
      <Group title="Button: every tone at every size">
        {TONES.flatMap((tone) =>
          SIZES.map((size) => (
            <Button key={`${tone}-${size}`} tone={tone} size={size}>
              {tone} {size}
            </Button>
          )),
        )}
      </Group>
      <Group title="Button: with an icon, and disabled">
        {TONES.map((tone) => (
          <Button key={`i-${tone}`} tone={tone} icon="plus">
            {tone}
          </Button>
        ))}
        {TONES.map((tone) => (
          <Button key={`d-${tone}`} tone={tone} disabled>
            {tone} disabled
          </Button>
        ))}
        <Button icon="plus" disabled>
          Icon disabled
        </Button>
      </Group>
      <Group title="IconButton: sizes, active, badge, disabled">
        {ICON_SIZES.map((size) => (
          <IconButton key={size} icon="settings" label={`Settings, ${size}`} size={size} />
        ))}
        {ICON_SIZES.map((size) => (
          <IconButton key={`a-${size}`} icon="sidebar" label={`Sidebar, active ${size}`} size={size} active />
        ))}
        <IconButton icon="chat" label="Chat, working badge" badge={{ kind: "working" }} />
        <IconButton icon="review" label="Review, count badge" badge={{ kind: "count", count: 3 }} />
        <IconButton icon="review" label="Review, count over nine" badge={{ kind: "count", count: 12 }} />
        <IconButton icon="trash" label="Trash, disabled" disabled />
      </Group>
      <Group title="Segmented: icons only, radio, every size">
        {SEG_SIZES.map((size) => (
          <Segmented key={`n-${size}`} label={`Layout ${size}`} value={seg} choices={CHOICES} onChange={setSeg} size={size} />
        ))}
        {SEG_SIZES.map((size) => (
          <Segmented key={`i-${size}`} label={`Layout icons ${size}`} value={seg} choices={CHOICES} onChange={setSeg} size={size} iconsOnly />
        ))}
        {SEG_SIZES.map((size) => (
          <Segmented key={`r-${size}`} label={`Setting ${size}`} value={seg} choices={CHOICES} onChange={setSeg} size={size} radio />
        ))}
      </Group>
      <Group title="Disclosure, Kbd, BrandMark, Working">
        <div style={{ width: 280 }}>
          <Disclosure title="Backlinks" meta="2" defaultOpen>
            Two notes link here.
          </Disclosure>
          <Disclosure title="Closed by default">Details, out of the way until asked.</Disclosure>
        </div>
        <Kbd keys="Ctrl+K" />
        <Kbd keys="Ctrl+Shift+P" />
        <BrandMark className="size-7" />
        <BrandMark className="size-7" tile />
        <Working>Working on it</Working>
      </Group>
      <Group title="Chip, SearchField, Tabs, round primary IconButton">
        <Chip>Plain</Chip>
        <Chip selected onClick={() => {}}>
          Selected
        </Chip>
        <Chip onRemove={() => {}}>Removable</Chip>
        <SearchField value={find} onChange={setFind} placeholder="Find a card" />
        <SearchField value={find} onChange={setFind} placeholder="Find, small" size="sm" />
        <Tabs label="Kit tabs" value={tab} onChange={setTab} tabs={[{ value: "changes", label: "Changes", icon: "history", count: 4 }, { value: "sessions", label: "Sessions" }]} />
        <IconButton icon="send" label="Send, round primary" round primary />
      </Group>
      <Group title="DateField: typed as people say a day, with words that move with today for filters">
        <DateField label="Due" value={day} onChange={(next) => setDay(next ?? "")} time className="ui-field w-44!" />
        <DateField label="Filter" value={moving} onChange={(next) => setMoving(next ?? "")} words className="ui-field w-44!" />
      </Group>
      <Group title="EmptyState and ErrorState">
        <EmptyState icon="trash" title="The trash is empty." text="Pages you trash wait here." action={{ label: "Open Home", run: () => {} }} />
        <ErrorState message="The file could not be read." onRetry={() => {}} />
      </Group>
      <h3>Skeleton shapes</h3>
      <div className="design-grid">
        {SHAPES.map((shape) => (
          <div key={shape} style={{ height: 200, overflow: "hidden" }}>
            <Skeleton shape={shape} label={`Loading ${shape}`} />
          </div>
        ))}
      </div>
      <h3>Wait, inline and view (delay 0)</h3>
      <div className="design-grid">
        <Wait label="Opening the board" delay={0} />
        <div style={{ height: 120 }}>
          <Wait label="Opening the page" view delay={0} />
        </div>
      </div>
      <KitOverlays />
    </Section>
  );
}
