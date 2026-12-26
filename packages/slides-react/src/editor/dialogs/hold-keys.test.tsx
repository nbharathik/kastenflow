import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { noteEditor } from "../focus/home.ts";
import { lazyPart } from "../lazy.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { HoldKeys, holdKeys } from "./hold-keys.tsx";

afterEach(cleanup);

function setup() {
  let arrive = (): void => {};
  const onClose = vi.fn();
  const behind = vi.fn();
  const Waiting = () => <HoldKeys onClose={onClose} />;
  const part = lazyPart<object>(
    () =>
      new Promise((resolve) => {
        arrive = () =>
          resolve(() => (
            <Dialog title="Find" onClose={onClose}>
              <input aria-label="Words" />
            </Dialog>
          ));
      }),
    Waiting,
  );
  render(
    <div tabIndex={0} data-testid="slide" onKeyDown={behind}>
      <part.Part />
    </div>,
  );
  screen.getByTestId("slide").focus();
  return { arrive: () => act(async () => arrive()), onClose, behind };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const type = (words: string) => {
  for (const key of words) fireEvent.keyDown(document.activeElement!, { key });
};

describe("the keys while a dialog is loading", () => {
  it("keeps them from the slide and types them into the dialog when it is there", async () => {
    const { arrive, behind } = setup();
    type("chartx");
    fireEvent.keyDown(document.activeElement!, { key: "Backspace" });
    expect(behind).not.toHaveBeenCalled();
    await arrive();
    await waitFor(() => expect((screen.getByLabelText("Words") as HTMLInputElement).value).toBe("chart"));
    // From then on they are the dialog's own.
    fireEvent.keyDown(screen.getByLabelText("Words"), { key: "a" });
    expect(behind).toHaveBeenCalledTimes(1);
  });

  it("closes the dialog on Escape before it has come", () => {
    const { onClose, behind } = setup();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    expect(behind).not.toHaveBeenCalled();
  });

  it("gives them back at once when the editor is closed before the dialog has come", async () => {
    const root = document.body.appendChild(document.createElement("div"));
    noteEditor(root);
    const { unmount } = render(<HoldKeys onClose={() => {}} />, { container: root });
    /** Whether a key gets through. */
    const press = () => fireEvent.keyDown(document.body, { key: "a" });
    expect(press()).toBe(false);
    unmount();
    root.remove();
    await wait(5);
    expect(press()).toBe(true);
  });

  it("looks only at the page it began on, also when that is gone", async () => {
    const failed = vi.fn();
    process.once("uncaughtException", failed);
    holdKeys(() => {}).done();
    vi.stubGlobal("document", undefined);
    await wait(40);
    vi.unstubAllGlobals();
    process.removeListener("uncaughtException", failed);
    expect(failed).not.toHaveBeenCalled();
  });
});
