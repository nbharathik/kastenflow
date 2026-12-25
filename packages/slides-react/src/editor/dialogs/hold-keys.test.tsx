import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lazyPart } from "../lazy.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { HoldKeys } from "./hold-keys.tsx";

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
});
