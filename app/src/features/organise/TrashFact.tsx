// "In the trash after this: 4 pages", which opens the list of them.

import { useRef, useState } from "react";

import { Popup } from "../pages/page/Popup";
import { count } from "./model";

export function TrashFact({ titles }: { titles: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (titles.length === 0) return <p>Nothing goes to the trash.</p>;
  return (
    <div className="or-trash">
      <button ref={button} type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        In the trash after this: {count(titles.length, "page")}
      </button>
      {open && (
        <Popup label="In the trash after this" className="kasten-popup or-trash-list" anchor={button} firstFocused={false} onClose={() => setOpen(false)}>
          <ul>
            {titles.map((title, i) => (
              <li key={`${title}-${i}`}>{title}</li>
            ))}
          </ul>
        </Popup>
      )}
    </div>
  );
}
