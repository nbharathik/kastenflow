// The small bar of an animation that is pointed at or picked: change it in words, open its panel, and a menu with the rest. A page, a
// deck and a whiteboard show the same one; what only one of them can do comes in as `actions`. The place decides when the bar is seen:
// it gives `className` its hover and focus rules, and keeps the room for it.

import "./animations.css";

import { lazy, Suspense, useState } from "react";

import { Menu, type MenuEntry, type MenuItem } from "../../shell/Menu";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { askForAnimation, openAnimationPanel } from "./open";

const SaveAnimation = lazy(() => import("./SaveAsDialog").then((m) => ({ default: m.SaveAnimation })));

export interface AnimationToolsProps {
  path: string;
  /** What the place it stands in can do with it, such as its size or its caption. */
  actions?: MenuItem[];
  /** Takes it out of the place it stands in; the file stays. */
  onRemove?: () => void;
  className?: string;
}

export function AnimationTools({ path, actions = [], onRemove, className = "" }: AnimationToolsProps) {
  const [saving, setSaving] = useState(false);
  const icon = (name: Parameters<typeof Icon>[0]["name"]) => <Icon name={name} className="size-4" />;
  const items: MenuEntry[] = [
    { label: "Edit the code", icon: icon("code"), onSelect: () => openAnimationPanel(path, { code: true }) },
    { label: "Save as…", icon: icon("download"), onSelect: () => setSaving(true) },
    ...(actions.length > 0 ? (["divider", ...actions] satisfies MenuEntry[]) : []),
    ...(onRemove ? (["divider", { label: "Remove", icon: icon("remove"), onSelect: onRemove }] satisfies MenuEntry[]) : []),
  ];
  return (
    <div role="toolbar" aria-label="Animation" className={`kasten-animation-tools ${className}`}>
      <IconButton icon="sparkle" size="sm" label="Change it with AI" onClick={() => askForAnimation({ from: path })} />
      <IconButton icon="sliders" size="sm" label="Edit the animation" onClick={() => openAnimationPanel(path)} />
      <Menu label="More about the animation" buttonClass="ui-icon-btn is-sm" items={items}>
        <Icon name="more" className="size-[15px]" />
      </Menu>
      {saving && (
        <Suspense fallback={null}>
          <SaveAnimation path={path} onClose={() => setSaving(false)} />
        </Suspense>
      )}
    </div>
  );
}
