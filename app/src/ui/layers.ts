// What is open over the window (dialogs, popups, menus), the latest on top.
// Escape is for the top one alone, so one press closes one thing.

const open: symbol[] = [];

export interface Layer {
  /** Whether nothing was opened over it since. */
  isTop(): boolean;
  close(): void;
}

/** Puts a layer on top, until it is closed. */
export function openLayer(): Layer {
  const me = Symbol("layer");
  open.push(me);
  return {
    isTop: () => open.at(-1) === me,
    close: () => {
      const at = open.indexOf(me);
      if (at >= 0) open.splice(at, 1);
    },
  };
}
