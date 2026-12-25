// The fields of the settings form. Each letter goes into the widget at once.

import type { InputHTMLAttributes, KeyboardEvent } from "react";

import { Menu } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { Segmented } from "../../../ui/Segmented";
import { useTyped } from "../view/parts/typed";

interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur"> {
  value: string;
  onChange(value: string): void;
}

export function TextInput({ value, onChange, className = "", ...rest }: TextInputProps) {
  const { text, type, leave } = useTyped(value, onChange);
  return <input autoComplete="off" className={`ui-field ${className}`} {...rest} value={text} onChange={(event) => type(event.target.value)} onBlur={leave} />;
}

/** Yes or no. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return (
    <label className="kasten-w-set-switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span aria-hidden="true" />
    </label>
  );
}

const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** One of the table's options; where none is set and the table has no usual one, "Auto" is picked. */
export function OptionInput({ label, options, value, usual, onChange }: { label: string; options: readonly string[]; value: string | undefined; usual: string | undefined; onChange(value: string | null): void }) {
  const choices = [...(usual === undefined ? [{ value: "", label: "Auto" }] : []), ...options.map((option) => ({ value: option, label: sentence(option) }))];
  const picked = value ?? usual ?? "";
  const choose = (next: string) => {
    if (next !== picked) onChange(next || null);
  };
  if (choices.length <= 3 && choices.reduce((sum, choice) => sum + choice.label.length, 0) <= 18) return <Segmented radio label={label} value={picked} choices={choices} onChange={choose} />;
  const now = choices.find((choice) => choice.value === picked)?.label ?? "";
  return (
    <Menu label={`${label}: ${now}`} items={choices.map((choice) => ({ label: choice.label, checked: choice.value === picked, onSelect: () => choose(choice.value) }))} buttonClass="ui-btn is-lg kasten-w-set-pick" wrapClass="flex w-full">
      <span className="truncate">{now}</span>
      <Icon name="chevron-down" className="size-3.5 text-muted" />
    </Menu>
  );
}

/** Enter in a field, but not the one that ends a composed letter. */
export const onEnter = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  run();
};
