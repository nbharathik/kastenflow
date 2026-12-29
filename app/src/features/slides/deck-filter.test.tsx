// The one field and the filters of the Slides page: what they leave, how they are said, and the ways back.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, NoteMeta, VaultClient } from "../../lib/vault/types";
import { useListKeys } from "../../ui/useListKeys";
import { useWorkspace } from "../workspace/store";
import { choicesFor, filterWords, NO_FILTERS, stillThere, throughFilters } from "./deck-filter";
import { DeckTools } from "./DeckTools";
import { FoundPlace } from "./FoundPlace";
import type { FoundSlidesProps } from "./found-slides";
import { KEPT_DECKS, readDeckInfo } from "./kept-decks";
import { type DeckFind, useDeckFind } from "./use-deck-find";

const deck = (title: string, year: number, project: string | null = null): DeckInfo => ({ path: `library/${title.toLowerCase()}.deck`, title, project, slides: 3, modified: new Date(year, 5, 1).getTime(), size: 10, problem: null });
const LIST = [deck("Alpha", 2026, "trip"), deck("Beta", 2026), deck("Gamma", 2025), deck("Delta", 2025, "trip")];
const [alpha, beta, gamma, delta] = LIST as [DeckInfo, DeckInfo, DeckInfo, DeckInfo];
const DESIGNS: Record<string, string> = { [alpha.path]: "Light", [beta.path]: "Bold", [gamma.path]: "Bold", [delta.path]: "Light" };
const TITLES = new Map([["trip", "Japan trip"]]);
const given = (path: string) => (path === gamma.path ? 5000 : null);
const facts = { designs: new Map(Object.entries(DESIGNS)), given };

afterEach(cleanup);

describe("the filters", () => {
  const names = (filters: Partial<typeof NO_FILTERS>) => throughFilters(LIST, { ...NO_FILTERS, ...filters }, facts).map(({ title }) => title);

  it("leave the decks that fit all of them", () => {
    expect(names({})).toHaveLength(4);
    expect(names({ project: "trip" })).toEqual(["Alpha", "Delta"]);
    expect(names({ project: "" })).toEqual(["Beta", "Gamma"]);
    expect(names({ design: "Bold", year: 2025 })).toEqual(["Gamma"]);
    expect(names({ given: true })).toEqual(["Gamma"]);
    expect(names({ given: false, project: "" })).toEqual(["Beta"]);
  });

  it("offer only what some deck is, and are said in words", () => {
    const choices = choicesFor(LIST, TITLES, facts);
    expect(choices).toEqual({ projects: [{ key: "trip", title: "Japan trip" }], designs: ["Bold", "Light"], years: [2026, 2025], given: true });
    expect(filterWords({ project: "trip", design: "Bold", year: 2025, given: false }, choices).map(({ words }) => words)).toEqual(["Japan trip", "Bold", "Edited in 2025", "Talk not given"]);
  });

  it("let go of what no deck is any more, and of a design only once all were read", () => {
    const choices = choicesFor([beta], TITLES, { designs: new Map([[beta.path, "Bold"]]) });
    const chosen = { project: "trip", design: "Light", year: 2025, given: true };
    expect(stillThere(chosen, choices, true)).toEqual(NO_FILTERS);
    expect(stillThere(chosen, choices, false).design).toBe("Light");
    const fits = { ...NO_FILTERS, project: "" };
    expect(stillThere(fits, choices, true)).toBe(fits);
  });
});

let find: DeckFind;
const Slides = ({ query, project }: FoundSlidesProps) => <p>{`slides for ${query} in ${project ?? "all"}`}</p>;
function Page({ given: at }: { given?: typeof given }) {
  const row = useRef<HTMLDivElement>(null);
  find = useDeckFind({ list: LIST, notes: [] as NoteMeta[], titles: TITLES, given: at });
  const keys = useListKeys({ rows: [] });
  return (
    <>
      <DeckTools row={row} keys={keys} find={find} sort="recent" onSort={() => {}} view="grid" onView={() => {}} />
      <ul>
        {find.found.map(({ path, title }) => (
          <li key={path}>{title}</li>
        ))}
      </ul>
      <FoundPlace find={find} slides={Slides} />
    </>
  );
}

describe("on the page", () => {
  const read = vi.fn((path: string) => Promise.resolve({ path, text: JSON.stringify({ theme: { name: DESIGNS[path] } }), hash: "h", modified: 1 }));
  beforeEach(() => {
    read.mockClear();
    useWorkspace.setState({ client: { deck: read } as unknown as VaultClient });
  });
  const shown = () => screen.queryAllByRole("listitem").map((el) => el.textContent);
  const button = () => screen.getByRole("button", { name: "Filter the decks" });
  const choose = async (kind: string, value: string) => {
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole("menuitem", { name: kind }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: value }));
  };

  it("reads no deck until somebody comes near the filters", async () => {
    render(<Page />);
    expect(read).not.toHaveBeenCalled();
    fireEvent.pointerEnter(button().parentElement!.parentElement!);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(find.choices.designs).toEqual(["Bold", "Light"]));
    expect(find.reading).toBe(false);
  });

  it("says what is chosen in small words, how many decks that leaves, and takes each away again", async () => {
    render(<Page given={given} />);
    expect(screen.queryByRole("button", { name: "show all" })).toBeNull();
    await choose("Project", "Japan trip");
    expect(shown()).toEqual(["Alpha", "Delta"]);
    expect(screen.getByRole("status").textContent).toBe("2 of 4");
    await choose("Last edited", "2025");
    expect(shown()).toEqual(["Delta"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Japan trip" }));
    expect(shown()).toEqual(["Gamma", "Delta"]);
    // The word that was pressed is gone; the keyboard is still here.
    expect(document.activeElement).toBe(button());
    await choose("Talk", "Given");
    expect(shown()).toEqual(["Gamma"]);
    fireEvent.click(screen.getByRole("button", { name: "show all" }));
    expect(shown()).toHaveLength(4);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not offer whether a talk was given when that is not known", () => {
    render(<Page />);
    fireEvent.click(button());
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).not.toContain("Talk");
  });

  it("filters by design", async () => {
    render(<Page />);
    fireEvent.pointerEnter(button().parentElement!.parentElement!);
    await waitFor(() => expect(find.choices.designs).toHaveLength(2));
    await choose("Design", "Bold");
    expect(shown()).toEqual(["Beta", "Gamma"]);
  });

  it("finds by name, hands the words to the place under the names, and shows all again", async () => {
    render(<Page />);
    expect(screen.queryByText(/^slides for/)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Find a deck" }), { target: { value: "ta" } });
    await waitFor(() => expect(shown()).toEqual(["Beta", "Delta"]));
    expect(screen.getByText("slides for ta in all")).toBeTruthy();
    await choose("Project", "Japan trip");
    expect(screen.getByText("slides for ta in trip")).toBeTruthy();
    expect(shown()).toEqual(["Delta"]);
    fireEvent.click(screen.getByRole("button", { name: "show all" }));
    await waitFor(() => expect(shown()).toHaveLength(4));
  });
});

describe("a deck kept from last time", () => {
  it("is read back whole, and anything else is none", () => {
    expect(readDeckInfo(JSON.parse(JSON.stringify(alpha)))).toEqual(alpha);
    expect(readDeckInfo({ ...alpha, modified: "today" })).toBeNull();
    expect([null, 3, {}].map(readDeckInfo)).toEqual([null, null, null]);
    expect(KEPT_DECKS.idOf(alpha)).toBe(alpha.path);
  });
});
