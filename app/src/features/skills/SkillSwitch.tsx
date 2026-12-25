import "./skills.css";

/** A skill's switch: on, and the assistant follows it. */
export function SkillSwitch({ title, on, onSwitch }: { title: string; on: boolean; onSwitch: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={`Use “${title}”`} title={on ? "On: your AI follows it" : "Off: no AI reads it"} className="kasten-skill-switch" onClick={() => onSwitch(!on)} />;
}
