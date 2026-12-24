// The few signs of the row under an animation, drawn here so the package needs no set of icons.

const PATHS = {
  play: "M7 4.5v15l12-7.5z",
  pause: "M8 5v14M16 5v14",
  again: "M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5",
  back: "M15 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
  full: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill={name === "play" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
