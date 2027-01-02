// Customize: a small popover to turn sections on and off, drag them into
// order (or move them with the arrows), and put the usual set back.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { Customize, loadCustomize } from "./Customize";
import { sameList, type SectionDef } from "./sections";

type Id = "a" | "b" | "c" | "d";
const DEFS: SectionDef<Id>[] = [
  { id: "a", label: "Alpha", icon: "home", hint: "The first", zone: "main" },
  { id: "b", label: "Beta", icon: "home", hint: "The second", zone: "side" },
  { id: "c", label: "Gamma", icon: "home", hint: "The third", zone: "main" },
  { id: "d", label: "Delta", icon: "home", hint: "The fourth", zone: "side" },
];
const USUAL: Id[] = ["a", "b"];

/** A parent that keeps the choice, as Home's does in its preferences. */
function Host({ start = USUAL, onChange = () => {}, resetLabel }: { start?: Id[]; onChange?: (next: Id[]) => void; resetLabel?: string }) {
  const [sections, set] = useState<Id[]>(start);
  return (
    <>
      <Customize
        label="Home"
        defs={DEFS}
        sections={sections}
        defaults={USUAL}
        resetLabel={resetLabel}
        onChange={(next) => {
          set(next);
          onChange(next);
        }}
      />
      <output aria-label="Choice">{sections.join(",")}</output>
    </>
  );
}

// The menu's code is here, as it is once the pointer reached the button.
beforeAll(async () => {
  await loadCustomize();
});

const open = () => {
  fireEvent.click(screen.getByRole("button", { name: "Customize home" }));
  return screen.getByRole("dialog", { name: "Customize home" });
};
const choice = () => screen.getByLabelText("Choice").textContent;
const order = (menu: HTMLElement) => within(menu).getAllByRole("listitem").map((li) => li.textContent?.replace(/Side|Move.*/g, "").trim());

afterEach(cleanup);

describe("Customize", () => {
  it("has other ways to change the dashboard before the list of its sections", () => {
    render(<Customize label="Home" defs={DEFS} sections={USUAL} defaults={USUAL} onChange={() => {}} lead={<button>Edit as a page</button>} />);
    expect(within(open()).getAllByRole("button")[0]!.textContent).toBe("Edit as a page");
  });

  it("lists the shown sections first, in their order, then the ones left off", () => {
    render(<Host start={["c", "a"]} />);
    expect(order(open())).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
  });

  it("turns a section on or off", () => {
    render(<Host />);
    const menu = open();
    fireEvent.click(within(menu).getByRole("checkbox", { name: "Gamma" }));
    expect(choice()).toBe("a,b,c");
    fireEvent.click(within(menu).getByRole("checkbox", { name: "Alpha" }));
    expect(choice()).toBe("b,c");
    expect((within(menu).getByRole("checkbox", { name: "Alpha" }) as HTMLInputElement).checked).toBe(false);
  });

  it("goes on from the last press while a choice is still being saved", async () => {
    const written: Id[][] = [];
    function Slow() {
      const [sections, set] = useState<Id[]>(USUAL);
      const save = async (next: Id[]) => {
        await new Promise((done) => setTimeout(done, 5));
        written.push(next);
        set(next);
      };
      return <Customize label="Home" defs={DEFS} sections={sections} defaults={USUAL} onChange={save} />;
    }
    render(<Slow />);
    const menu = open();
    const box = (name: string) => within(menu).getByRole("checkbox", { name }) as HTMLInputElement;
    fireEvent.click(box("Gamma"));
    expect(box("Gamma").checked).toBe(true);
    fireEvent.click(box("Delta"));
    fireEvent.click(box("Alpha"));
    await vi.waitFor(() => expect(written).toEqual([["a", "b", "c"], ["a", "b", "c", "d"], ["b", "c", "d"]]));
    expect(box("Alpha").checked).toBe(false);
  });

  it("keeps a section's hint for its tooltip and marks the ones that sit at the side", () => {
    render(<Host />);
    const menu = open();
    expect(within(menu).getByRole("checkbox", { name: "Beta" }).closest("label")!.title).toBe("The second");
    expect(within(menu).getAllByText("Side")).toHaveLength(2);
  });

  describe("dragging", () => {
    // The click that ends a drag is swallowed until the next task.
    afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));
    /** Rows 28 px tall, one under the other, as the browser lays them out. */
    const place = (menu: HTMLElement) =>
      within(menu)
        .getAllByRole("listitem")
        .forEach((li) => {
          Object.defineProperty(li, "offsetTop", { configurable: true, get: () => [...li.parentElement!.children].indexOf(li) * 28 });
          li.getBoundingClientRect = () => ({ top: 0, height: 28 }) as DOMRect;
        });
    const carry = (li: HTMLElement, from: number, to: number) => {
      fireEvent.pointerDown(li, { button: 0, clientY: from });
      fireEvent.pointerMove(window, { clientY: to });
    };

    it("puts a section where it is let go, and tells it once", () => {
      const onChange = vi.fn();
      render(<Host start={["a", "b", "c"]} onChange={onChange} />);
      const menu = open();
      place(menu);
      carry(within(menu).getAllByRole("listitem")[1]!, 42, 14);
      expect(order(menu)).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.pointerUp(window);
      expect(choice()).toBe("c,a,b");
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("puts it back with Escape, and leaves the popover open", () => {
      render(<Host start={["a", "b", "c"]} />);
      const menu = open();
      place(menu);
      carry(within(menu).getAllByRole("listitem")[0]!, 14, 70);
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(order(menu)).toEqual(["Alpha", "Gamma", "Beta", "Delta"]);
      expect(choice()).toBe("a,b,c");
      expect(screen.getByRole("dialog", { name: "Customize home" })).toBeTruthy();
    });

    it("keeps a section in its own column, at the end it was let go nearest to", () => {
      render(<Host start={["a", "b", "c"]} />);
      const menu = open();
      place(menu);
      // Alpha to below Beta, which is at the side.
      carry(within(menu).getAllByRole("listitem")[0]!, 14, 70);
      fireEvent.pointerUp(window);
      expect(order(menu)).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
    });

    it("leaves a section that is off where it is", () => {
      render(<Host start={["a", "b", "c"]} />);
      const menu = open();
      place(menu);
      carry(within(menu).getAllByRole("listitem")[3]!, 98, 14);
      fireEvent.pointerUp(window);
      expect(choice()).toBe("a,b,c");
    });
  });

  it("moves a section with the arrows too, for the keyboard, one place in its own column", async () => {
    render(<Host start={["a", "b", "c"]} />);
    const menu = open();
    const button = (name: string) => within(menu).getByRole("button", { name }) as HTMLButtonElement;
    expect(order(menu)).toEqual(["Alpha", "Gamma", "Beta", "Delta"]);
    expect(button("Move Alpha up").disabled).toBe(true);
    expect(button("Move Gamma down").disabled).toBe(true);
    // The only one at the side: past the main column's there is nowhere to go.
    expect([button("Move Beta up").disabled, button("Move Beta down").disabled]).toEqual([true, true]);
    button("Move Gamma up").focus();
    fireEvent.click(button("Move Gamma up"));
    expect(choice()).toBe("c,a,b");
    // It is the first now and cannot go up: the keyboard is at the other arrow.
    await waitFor(() => expect(document.activeElement).toBe(button("Move Gamma down")));
    fireEvent.click(button("Move Gamma down"));
    expect(choice()).toBe("a,c,b");
    expect(within(menu).queryByRole("button", { name: "Move Delta up" })).toBeNull();
  });

  it("puts the usual set back with a button that says what it does, and is quiet while it is so", () => {
    render(<Host start={["b", "d"]} resetLabel="Reset to the simple layout" />);
    const menu = open();
    const reset = within(menu).getByRole("button", { name: "Reset to the simple layout" }) as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    expect(sameList(choice()!.split(","), USUAL)).toBe(true);
    expect(reset.disabled).toBe(true);
  });

  it("says Reset to the usual unless told otherwise, and closes with Escape", () => {
    render(<Host />);
    const menu = open();
    expect(within(menu).getByRole("button", { name: "Reset to the usual" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Customize home" })).toBeNull();
  });
});
