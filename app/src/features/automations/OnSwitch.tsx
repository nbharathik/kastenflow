// The switch of an automation. It shows how things are: turning on asks
// first (TurnOn.tsx), so it moves only once that is said.

interface Props {
  title: string;
  on: boolean;
  /** In a list with keys, where Space on the row does the same. */
  inList?: boolean;
  onPress(): void;
}

export function OnSwitch({ title, on, inList, onPress }: Props) {
  return <button type="button" role="switch" aria-checked={on} aria-label={`${title}: on`} title={on ? "Turn off" : "Turn on"} tabIndex={inList ? -1 : undefined} className="kasten-auto-switch" onClick={onPress} />;
}
