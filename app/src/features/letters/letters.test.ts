import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { placeLabels, shared, type Spot } from "./boxes";
import { endLetters, toggle } from "./letters";
import { KEYS, letterOf, MOST, namesFor } from "./names";

const free = (names: string[]) => names.every((name) => names.every((other) => other === name || !other.startsWith(name)));

describe("the letters", () => {
  it("are one each for a few things, and never the start of another's", () => {
    expect(namesFor([2, 1])).toEqual(["f", "j", "d"]);
    for (const sizes of [[26], [27], [10, 40, 3], [300], Array.from({ length: 40 }, () => 3)]) {
      const names = namesFor(sizes);
      expect(new Set(names).size).toBe(sizes.reduce((a, b) => a + b, 0));
      expect(free(names)).toBe(true);
    }
    expect(namesFor([2000])).toHaveLength(MOST);
  });

  it("stay the same for one part when another has more in it", () => {
    expect(namesFor([20, 50]).slice(0, 20)).toEqual(namesFor([20, 12]).slice(0, 20));
  });

  it("go by the place of the key where the keyboard writes another alphabet", () => {
    expect(letterOf({ key: "ф", code: "KeyA" })).toBe("a");
    expect(letterOf({ key: "A", code: "KeyQ" })).toBe("a");
    expect(letterOf({ key: "3", code: "Digit3" })).toBeNull();
    expect(new Set(KEYS).size).toBe(26);
  });
});

describe("a label's place", () => {
  const room = { left: 0, top: 0, right: 400, bottom: 300 };
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height });

  it("is off the words of its thing, inside the window, and off the other labels", () => {
    const spots: Spot[] = [
      { box: box(0, 0, 120, 28), words: [box(30, 6, 80, 16)] },
      { box: box(0, 30, 60, 24), words: [box(4, 34, 52, 16)] },
      { box: box(62, 30, 60, 24), words: [box(66, 34, 52, 16)] },
      { box: box(372, 270, 28, 28), words: [box(378, 276, 16, 16)] },
    ];
    const size = { width: 20, height: 16 };
    const at = placeLabels(spots, spots.map(() => size), room).map(({ left, top }) => box(left, top, size.width, size.height));
    at.forEach((label, i) => {
      expect(spots[i]!.words.some((words) => shared(words, label))).toBe(false);
      expect(shared(label, room)).toEqual(label);
      expect(at.some((other, j) => j !== i && shared(other, label))).toBe(false);
    });
  });
});

describe("typing the letters", () => {
  const labels = () => [...document.querySelectorAll<HTMLElement>(".kasten-letter:not([hidden])")].map((el) => el.textContent);
  const press = (key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    // No layout here: every element has a place of its own, in the order of the page.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const at = [...document.querySelectorAll("*")].indexOf(this);
      return new DOMRect(10, at * 20, 100, 18);
    });
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    document.elementFromPoint = (_x, y) => document.querySelectorAll("*")[Math.floor(y / 20)] ?? null;
  });
  afterEach(() => {
    endLetters();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("presses the thing once, and writes nothing in the field that has the focus", () => {
    document.body.innerHTML = "<input id=a><button id=b>B</button><button disabled>C</button><button aria-hidden=true>D</button>";
    const clicked = vi.fn();
    document.querySelector("#b")!.addEventListener("click", clicked);
    document.querySelector<HTMLElement>("#a")!.focus();
    toggle();
    expect(labels()).toEqual(["F", "J"]);
    expect(press("j").defaultPrevented).toBe(true);
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(labels()).toEqual([]);
    toggle();
    press("f");
    expect(document.activeElement?.id).toBe("a");
  });

  it("narrows, takes a letter back, and goes with Esc or another shortcut", () => {
    document.body.innerHTML = "<button>x</button>".repeat(30);
    toggle();
    expect(labels()).toHaveLength(30);
    press("j");
    expect(labels()).toHaveLength(4);
    press("Backspace");
    expect(labels()).toHaveLength(30);
    const escape = press("Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(labels()).toEqual([]);
    toggle();
    expect(press("k", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(labels()).toEqual([]);
  });

  it("goes when most of what had letters is gone", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "<main><button>x</button><button>y</button><button>z</button></main>";
    toggle();
    expect(labels()).toHaveLength(3);
    document.querySelector("button")!.remove();
    vi.advanceTimersByTime(300);
    expect(labels()).toEqual(["J", "D"]);
    document.querySelector("main")!.innerHTML = "";
    vi.advanceTimersByTime(300);
    expect(labels()).toEqual([]);
    vi.useRealTimers();
  });

  it("is for the dialog or the menu on top alone, and leaves the menu open", () => {
    document.body.innerHTML = '<button>under</button><div role="dialog" aria-modal="true"><button>in</button></div><div role="menu" tabindex="-1"><button role="menuitem">one</button><button role="menuitem">two</button></div>';
    const down = vi.fn();
    document.addEventListener("pointerdown", down, true);
    toggle();
    expect(labels()).toEqual(["F", "J"]);
    press("f");
    expect(down).not.toHaveBeenCalled();
    document.querySelector('[role="menu"]')!.remove();
    toggle();
    expect(labels()).toEqual(["F"]);
    document.removeEventListener("pointerdown", down, true);
  });

  it("presses an entry that acts as it is pressed, and leaves the field its focus", () => {
    document.body.innerHTML = '<input id=a><ul role="listbox"><li role="option">one</li></ul>';
    const took = vi.fn((event: Event) => event.preventDefault());
    document.querySelector("li")!.addEventListener("mousedown", took);
    document.querySelector<HTMLElement>("#a")!.focus();
    toggle();
    press("j");
    expect(took).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe("a");
  });
});
