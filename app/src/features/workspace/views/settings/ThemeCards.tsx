// Settings → Appearance: the theme as three cards, each with a small picture
// of a window in that theme (CSS only). Same setting as the old segmented
// control; it is a radio group, so the arrow keys move between the cards.

import "./theme-cards.css";

import type { ThemePref } from "../../theme";

const CARDS: { id: ThemePref; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function ThemeCards({ value, onChange }: { value: ThemePref; onChange: (value: ThemePref) => void }) {
  return (
    <div role="radiogroup" aria-label="Theme" className="kasten-theme-cards">
      {CARDS.map((card) => (
        <button
          key={card.id}
          type="button"
          role="radio"
          aria-checked={value === card.id}
          tabIndex={value === card.id ? 0 : -1}
          className="kasten-theme-card"
          onClick={() => onChange(card.id)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const next = CARDS[(CARDS.findIndex((c) => c.id === card.id) + step + CARDS.length) % CARDS.length]!;
            onChange(next.id);
            (e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[CARDS.indexOf(next)])?.focus();
          }}
        >
          <span className={`kasten-theme-preview is-${card.id}`} aria-hidden="true">
            <span className="kasten-theme-half is-light" />
            <span className="kasten-theme-half is-dark" />
          </span>
          <span className="kasten-theme-name">{card.label}</span>
        </button>
      ))}
    </div>
  );
}
