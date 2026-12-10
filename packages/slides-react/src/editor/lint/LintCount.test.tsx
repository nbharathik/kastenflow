// No count of problems at the top of the slide view: the title bar shows none even when the deck has errors. The checks still run and
// are listed in the Lint dialog and the export check, where a person asks for them.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { TitleBar } from "../titlebar/TitleBar.tsx";
import { EditorUi } from "../ui-state.ts";
import { countProblems } from "./LintCount.tsx";
import { lintOf } from "./service.ts";
import { offEdge } from "./test-kit.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the title bar", () => {
  it("shows no count of errors and warnings, though the deck has an error that the check finds", async () => {
    const engine = await newDeck("Lint");
    engine.apply("add_slide", { layout: "blank" });
    const session = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000 });
    const blank = session.deck.slides[1]!.id;
    session.run(() => session.core.apply("add_elements", { slide: blank, elements: [offEdge("wide")] }));
    render(<TitleBar session={session} ui={new EditorUi()} />);
    const lint = lintOf(session);
    const release = lint.retain();
    await waitFor(() => expect([...lint.getSnapshot().issues.values()].flat().some((i) => i.severity === "error")).toBe(true), { timeout: 5000 });
    expect(screen.queryByRole("button", { name: /in this deck/ })).toBeNull();
    release();
    lint.dispose();
  });
});

describe("counting", () => {
  it("counts errors and warnings and leaves out what is only worth a look", () => {
    const issue = (severity: "error" | "warning" | "info") => ({ rule: "r", severity, message: "m", element: null }) as never;
    const counts = countProblems(new Map([["a", [issue("error"), issue("info")]], ["b", [issue("warning"), issue("warning")]]]));
    expect(counts).toEqual({ error: 1, warning: 2 });
  });
});
