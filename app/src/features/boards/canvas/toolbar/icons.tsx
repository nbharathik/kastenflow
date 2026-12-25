// The board's tool icons: the app's icon set at the toolbar's size.

import { Icon, type IconName } from "../../../../ui/Icon";

export type ToolIconName = IconName;

export function ToolIcon({ name, className = "size-[18px]" }: { name: ToolIconName; className?: string }) {
  return <Icon name={name} className={className} strokeWidth={1.7} />;
}

export const SELECT = "M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-2.7-6.4L6 18.5z";
export const HAND = "M8 12V6.5a1.5 1.5 0 013 0V11m0-5.5v-1a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V12m0-3a1.5 1.5 0 013 0v5.5a6.5 6.5 0 01-6.5 6.5h-1.2a6 6 0 01-4.8-2.4L4.6 14.9a1.6 1.6 0 012.4-2.1L8 14";
export const PEN = "M4 20l1.2-4.4L15.6 5.2a2.1 2.1 0 013 3L8.2 18.6zM13.5 7.3l3 3";
export const ERASER = "M8.5 20h11M4.4 15.6l9.2-9.2a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L12 20H8.8l-4.4-4.4z";

/** One of the tools' own drawings above. */
export function Glyph({ d, className = "size-[18px]" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
