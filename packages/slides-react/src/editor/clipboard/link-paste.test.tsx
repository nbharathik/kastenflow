// Pasting a link onto a slide: one web address is an embed (a video's player for a video site), Paste in place keeps the words, and
// words with a link in them are words. A link let go on the slide is the same.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openDeck } from "../filmstrip/test-support.ts";
import { askInPlace, forget } from "./store.ts";
import { Workspace } from "../SlidesEditor.tsx";

afterEach(cleanup);
beforeEach(forget);

function transfer(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getData: (type: string) => data.get(type) ?? "", setData: (type: string, value: string) => void data.set(type, value), files: [] as File[], types: [...data.keys()] };
}

async function open() {
  const made = await openDeck({ slides: 1 });
  made.session.slides.add({ layout: "blank" });
  made.session.select([]);
  const view = render(<Workspace session={made.session} ui={made.ui} />);
  const stage = () => view.container.querySelector<HTMLElement>(".ks-stage")!;
  return { ...made, view, stage };
}

describe("pasting one web address", () => {
  it("makes an embed of an ordinary page, selected, in one step of undo", async () => {
    const made = await open();
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": "https://example.com/docs\n" }) });
    const [one, ...more] = made.session.slide.elements;
    expect(more).toHaveLength(0);
    expect(one).toMatchObject({ type: "embed", url: "https://example.com/docs", design: { w: 1280, h: 800 } });
    expect(made.session.state.selection).toEqual([one?.id]);
    act(() => made.session.undo());
    expect(made.session.slide.elements).toHaveLength(0);
  });

  it("makes a 16:9 player of a video site's link, and asks the host for its picture", async () => {
    const made = await open();
    const fetchPoster = vi.fn(async () => null);
    Object.assign(made.host, { fetchPoster });
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s" }) });
    expect(made.session.slide.elements[0]).toMatchObject({ type: "embed", provider: "youtube", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s", design: { w: 1280, h: 720 } });
    expect(fetchPoster).toHaveBeenCalledWith(expect.objectContaining({ provider: "youtube", id: "dQw4w9WgXcQ" }));
  });

  it("is words when it is Paste in place (Ctrl+Shift+V), which keeps the text", async () => {
    const made = await open();
    askInPlace();
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": "https://example.com/docs" }) });
    expect(made.session.slide.elements[0]).toMatchObject({ type: "text" });
  });

  it("is words when there are other words with it, or two links", async () => {
    const made = await open();
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": "see https://example.com/docs for more" }) });
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": "https://a.example\nhttps://b.example" }) });
    expect(made.session.slide.elements.map((e) => e.type)).toEqual(["text", "text"]);
  });
});

describe("pasting the cells of a spreadsheet", () => {
  const cells = { "text/plain": "Year\tA\n2020\t2\n" };

  it("makes a table with every word, before the picture a spreadsheet adds, in one step of undo", async () => {
    const made = await open();
    const data = { ...transfer(cells), files: [new File(["x"], "cells.png", { type: "image/png" })] };
    fireEvent.paste(made.stage(), { clipboardData: data });
    const [one, ...more] = made.session.slide.elements;
    expect(more).toHaveLength(0);
    expect(one?.type === "table" ? one.rows.map((row) => row.cells.map((cell) => cell.text.paragraphs[0]?.runs[0]?.t)) : null).toEqual([["Year", "A"], ["2020", "2"]]);
    act(() => made.session.undo());
    expect(made.session.slide.elements).toHaveLength(0);
  });

  it("makes the box as tall as rows whose words wrap", async () => {
    const made = await open();
    const long = "A rather long description of a chair that has to go on more than one line of its cell";
    fireEvent.paste(made.stage(), { clipboardData: transfer({ "text/plain": `Name\tPrice\n${long}\t240\nLamp\t60\n` }) });
    const [one] = made.session.slide.elements;
    if (one?.type !== "table") throw new Error("not a table");
    const heights = one.rows.map((row) => row.height ?? 0);
    expect(heights[1]!).toBeGreaterThan(heights[2]!);
    expect(heights.reduce((sum, height) => sum + height, 0)).toBeCloseTo(one.h!, 0);
  });

  it("is words with Paste in place", async () => {
    const made = await open();
    askInPlace();
    fireEvent.paste(made.stage(), { clipboardData: transfer(cells) });
    expect(made.session.slide.elements[0]).toMatchObject({ type: "text" });
  });
});
