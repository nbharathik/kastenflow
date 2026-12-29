// The box of a to-do in a list of things to do: ticked and read out as any
// checkbox, and drawn as the round mark every list has (StatusMark.tsx). In
// a page's own text a to-do has a square box.

import "./status-mark.css";

import type { InputHTMLAttributes } from "react";

export function Tick({ className = "", ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <input type="checkbox" className={`ui-tick ${className}`} {...input} />;
}
