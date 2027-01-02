// The one frame every view stands in. Its name, its own tabs and its actions
// go into the row under the tabs (shell/TopBar.tsx), so a view starts with
// what is in it and not with a second title. Three widths: "view" for lists,
// which start at one fixed left edge, "wide" for what fills the window in
// columns, and "page" for what is read, a column in the middle. "full" is for
// a surface of its own (a graph, a board).
//
// The name is still the view's heading for screen readers. Where there is no
// such row (in a peek, in a test), the frame draws the name and the actions.

import "./kit.css";

import type { ReactNode } from "react";

import { Menu } from "../shell/Menu";
import { usePaneBar, type PaneBarParts } from "../shell/pane-bar";
import { Button, IconButton } from "./Button";
import { Icon } from "./Icon";

export type FrameWidth = "page" | "view" | "wide" | "full";

export interface ViewFrameProps extends PaneBarParts {
  /** The view's name, as the sidebar has it. */
  title?: string;
  width?: FrameWidth;
  className?: string;
  children: ReactNode;
}

export function ViewFrame({ title, width = "view", className = "", children, ...parts }: ViewFrameProps) {
  const inRow = usePaneBar(parts);
  return (
    <div className={`ui-frame is-${width} ${className}`}>
      {title !== undefined && (inRow ? <h1 className="sr-only">{title}</h1> : <Heading title={title} {...parts} />)}
      {children}
    </div>
  );
}

function Heading({ title, count, middle, aside, actions = [], more = [] }: PaneBarParts & { title: string }) {
  return (
    <header className="ui-frame-head">
      <h1>{title}</h1>
      {count !== undefined && <span className="ui-panebar-count">{count}</span>}
      {middle}
      <span className="flex-1" />
      {aside}
      {actions.map(({ id, label, icon, onSelect, text, active, disabled, menu }) =>
        menu ? (
          <Menu key={id} label={label} items={menu} buttonClass="ui-icon-btn">
            <Icon name={icon} className="size-[17px]" />
          </Menu>
        ) : text ? (
          <Button key={id} tone="primary" icon={icon} disabled={disabled} aria-pressed={active} onClick={onSelect}>
            {label}
          </Button>
        ) : (
          <IconButton key={id} icon={icon} label={label} active={active} disabled={disabled} onClick={onSelect} />
        ),
      )}
      {more.length > 0 && (
        <Menu label="More" items={more} buttonClass="ui-icon-btn">
          <Icon name="more" className="size-[17px]" />
        </Menu>
      )}
    </header>
  );
}
