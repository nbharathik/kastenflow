// What stands under a view that does not show all its entries.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useMemo, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { firstOf, KeptContext, useEntries, useKept, useStay } from "./entries";
import { EntriesFoot } from "./EntriesFoot";

const note = (i: number, more: Partial<NoteMeta> = {}) => ({ path: `p${i}`, title: `Page ${i}`, props: {}, ...more }) as NoteMeta;
const PAGES = Array.from({ length: 40 }, (_, i) => note(i + 1));

const onChange = vi.fn();
let put: (pages: NoteMeta[]) => void;
let made: (path: string) => void;

function View({ view, inPage }: { view: TagView; inPage: boolean }) {
  const [pages, setPages] = useState(PAGES);
  put = setPages;
  const kept = useKept(view.name, view, inPage);
  made = (path) => kept.keep([path]);
  return (
    <KeptContext value={kept}>
      <List pages={pages} view={view} inPage={inPage} />
    </KeptContext>
  );
}

function List({ pages, view, inPage }: { pages: NoteMeta[]; view: TagView; inPage: boolean }) {
  const entries = useEntries("work", view, inPage);
  // The same list while nothing changed, as in the views.
  const shown = useMemo(() => firstOf(pages, entries, (n) => n.path), [pages, entries]);
  useStay(entries, pages, shown);
  return (
    <>
      <ul>
        {shown.map((n) => (
          <li key={n.path}>{n.title}</li>
        ))}
      </ul>
      <EntriesFoot entries={entries} count={{ total: pages.length, left: pages.length - shown.length }} view={view} inPage={inPage} onChange={onChange} />
    </>
  );
}

const view = (more: Partial<TagView> = {}): TagView => ({ name: "List", type: "list", ...more });
const shown = () => screen.queryAllByRole("listitem").length;

afterEach(() => {
  cleanup();
  onChange.mockClear();
});

describe("the foot of a view", () => {
  it("is not there while all entries are", () => {
    render(<View view={view()} inPage={false} />);
    expect(shown()).toBe(40);
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("brings the next ones, and takes them back", () => {
    render(<View view={view({ limit: 10 })} inPage={false} />);
    expect(shown()).toBe(10);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(shown()).toBe(35);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(shown()).toBe(40);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(shown()).toBe(10);
    // The file is as it was: this was only for a look.
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says how many there are, and has the numbers to choose from", () => {
    render(<View view={view()} inPage />);
    fireEvent.click(screen.getByRole("button", { name: "15 of 40 shown. Choose how many" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "15" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "50" }));
    expect(onChange).toHaveBeenCalledWith(view({ page_limit: 50 }));
  });

  it("keeps a page in sight that was made just now", () => {
    render(<View view={view({ limit: 5 })} inPage={false} />);
    act(() => {
      put([...PAGES, note(41)]);
      made("p41");
    });
    expect(shown()).toBe(6);
    expect(screen.getByText("Page 41")).toBeTruthy();
  });

  it("keeps a page that was changed where it can be seen, though it stands further down now", () => {
    render(<View view={view({ limit: 5 })} inPage={false} />);
    // Filled in, it goes to the end of the order.
    act(() => put([...PAGES.filter((n) => n.path !== "p2"), note(2, { props: { status: "done" } })]));
    expect(screen.getByText("Page 2")).toBeTruthy();
    // One that only moved because others came before it does not.
    act(() => put([note(50), note(51), note(52), note(53), ...PAGES]));
    expect(screen.queryByText("Page 3")).toBeNull();
  });
});
