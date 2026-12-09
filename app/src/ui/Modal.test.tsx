// Modals over modals: a key is for the top one alone, Tab stays in it, and closing gives focus back only
// when nothing else took it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Modal } from "./Modal";

afterEach(cleanup);

const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });

function Both({ inner, onOuter, onInner }: { inner: boolean; onOuter: () => void; onInner: () => void }) {
  return (
    <>
      <Modal label="Outer" onClose={onOuter}>
        <button>outer first</button>
        <button>outer last</button>
      </Modal>
      {inner && (
        <Modal label="Inner" onClose={onInner}>
          <button>inner first</button>
          <button>inner last</button>
        </Modal>
      )}
    </>
  );
}

describe("modals over modals", () => {
  it("gives Escape to the modal on top, and then to the one beneath", () => {
    const onOuter = vi.fn();
    const onInner = vi.fn();
    const { rerender } = render(<Both inner onOuter={onOuter} onInner={onInner} />);
    press("Escape");
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onOuter).not.toHaveBeenCalled();
    // The top one is gone: the next Escape is the outer one's.
    rerender(<Both inner={false} onOuter={onOuter} onInner={onInner} />);
    press("Escape");
    expect(onOuter).toHaveBeenCalledTimes(1);
    expect(onInner).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab inside the modal on top", () => {
    render(<Both inner onOuter={vi.fn()} onInner={vi.fn()} />);
    const last = screen.getByRole("button", { name: "inner last" });
    act(() => last.focus());
    press("Tab");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "inner first" }));
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("skips a control that is not shown when it takes Tab round", () => {
    render(
      <Modal label="Hidden" onClose={vi.fn()}>
        <button>first</button>
        <div style={{ display: "none" }}>
          <button>folded away</button>
        </div>
        <button>last</button>
        <button style={{ visibility: "hidden" }}>invisible</button>
      </Modal>,
    );
    act(() => screen.getByRole("button", { name: "last" }).focus());
    press("Tab");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "first" }));
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "last" }));
  });

  it("gives focus back to where it was, unless something else took it", () => {
    function Page({ open }: { open: boolean }) {
      return (
        <>
          <button>opener</button>
          <input aria-label="chosen" />
          {open && (
            <Modal label="Palette" onClose={vi.fn()}>
              <button>inside</button>
            </Modal>
          )}
        </>
      );
    }
    const opener = () => screen.getByRole("button", { name: "opener" });
    const { rerender } = render(<Page open={false} />);
    act(() => opener().focus());
    rerender(<Page open />);
    rerender(<Page open={false} />);
    expect(document.activeElement).toBe(opener());

    // A command moved focus on purpose before the palette closed: that stays.
    act(() => opener().focus());
    rerender(<Page open />);
    act(() => screen.getByLabelText("chosen").focus());
    rerender(<Page open={false} />);
    expect(document.activeElement).toBe(screen.getByLabelText("chosen"));
  });
});
