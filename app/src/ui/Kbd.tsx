// A quiet keycap for a shortcut: "Mod+K" is one cap, "Ctrl K" or "⌘K" by
// system. Keys pressed one after the other are written with a space and get a
// cap each: "G S". Keys a person has set themselves come ready written from
// the keymap (features/shortcuts) and are drawn as they are.

import { isMac } from "../features/shortcuts/keymap";

const MAC: Record<string, string> = { Mod: "⌘", Ctrl: "⌃", Alt: "⌥", Shift: "⇧" };

/** One press as this system writes it. */
export function capOf(press: string, mac: boolean): string {
  // The "+" at the end is the key itself.
  const parts = press.split(/\+(?!$)/);
  const key = parts.pop()!;
  const held = parts.map((p) => (mac && p === "Mod" ? MAC.Mod! : p === "Mod" ? "Ctrl" : mac ? (MAC[p] ?? p) : p));
  return mac ? held.join("") + key : [...held, key].join(" ");
}

export function Kbd({ keys, className = "" }: { keys: string; className?: string }) {
  const mac = isMac();
  return (
    <span data-keys="" className={`inline-flex items-center gap-1 ${className}`}>
      {keys.split(" ").map((press, i) =>
        press === "then" ? (
          <span key={i}>then</span>
        ) : (
          <kbd key={i} className="ui-kbd">
            {capOf(press, mac)}
          </kbd>
        ),
      )}
    </span>
  );
}
