// The services a provider starts from, in groups: those that need a key,
// those on this computer, and any other server. They are radio buttons
// underneath, one tab stop for all, and the arrows move between them.

import { useId } from "react";

import { GROUPS, PRESETS, type PresetId } from "./presets";

export function ServicePicker({ value, onChange, autoFocus = false }: { value: PresetId; onChange(id: PresetId): void; autoFocus?: boolean }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Service" className="flex flex-col gap-2 @md:flex-row @md:flex-wrap @md:gap-x-5">
      {GROUPS.map((group) => (
        <div key={group.id} className="flex min-w-0 flex-col gap-1">
          <span id={`${name}-${group.id}`} className="text-12 text-muted">
            {group.label}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.filter((p) => p.group === group.id).map((preset) => (
              <label key={preset.id} className="relative min-w-0 cursor-pointer">
                <input
                  type="radio"
                  name={name}
                  value={preset.id}
                  checked={value === preset.id}
                  autoFocus={autoFocus && value === preset.id}
                  aria-describedby={`${name}-${group.id}`}
                  onChange={() => onChange(preset.id)}
                  className="peer sr-only"
                />
                <span className="flex h-8 items-center rounded-md border border-line-strong px-2.5 text-13 text-ink hover:bg-hover peer-checked:border-accent peer-checked:ring-1 peer-checked:ring-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                  {preset.title ?? preset.label}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
