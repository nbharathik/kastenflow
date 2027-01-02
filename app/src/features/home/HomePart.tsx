// One of Home's parts as a block of a page (`![[#view:Today]]`): the part
// itself, with Home's keys, so what is done in it here is done on Home too.

import "../dashboard/dashboard.css";
import "./home.css";
import "./cards.css";
import "./narrow.css";

import { useEffect, useRef } from "react";
import { create } from "zustand";

import { PlaceContext } from "../workspace/place-state";
import { CaptureBar } from "./CaptureBar";
import { useHomeKeys } from "./home-keys";
import { HomeSectionView } from "./HomeSections";
import { useKeptRoom } from "./kept-room";
import { HOME_PARTS, type HomePartId } from "./parts";

type Shown = Readonly<Record<string, readonly HomePartId[]>>;

/** The parts that stand on each page now: the to-dos leave out what Today or the next dates beside them list, as on Home. */
const usePartsOn = create<Shown>()(() => ({}));

const NONE: readonly HomePartId[] = [];

function usePartsBeside(page: string, id: HomePartId): readonly HomePartId[] {
  useEffect(() => {
    usePartsOn.setState((s) => ({ [page]: [...(s[page] ?? NONE), id] }));
    return () =>
      usePartsOn.setState((s) => {
        const left = [...(s[page] ?? NONE)];
        left.splice(left.indexOf(id), 1);
        return { [page]: left };
      });
  }, [page, id]);
  return usePartsOn((s) => s[page] ?? NONE);
}

/** `page` is the page it stands on. */
export function HomePart({ id, page }: { id: HomePartId; page: string }) {
  const root = useRef<HTMLDivElement>(null);
  const beside = usePartsBeside(page, id);
  const { room, settled } = useKeptRoom(root);
  useHomeKeys(root, true);
  const held = room[id];
  const { label, none } = HOME_PARTS.find((part) => part.id === id)!;
  return (
    // What is open or chosen in the part is so again when Back comes to the page.
    <PlaceContext.Provider value={`home part|${page}`}>
      <div ref={root} className={`kasten-home kasten-home-part${id === "note" ? " is-line" : ""}`}>
        {id === "note" ? (
          <CaptureBar />
        ) : (
          <div className="kasten-home-cell" data-section={id} data-held={held ? "" : undefined} style={held ? { minHeight: held } : undefined}>
            <HomeSectionView id={id} withToday={beside.includes("schedule")} withDates={beside.includes("dates")} />
          </div>
        )}
        {/* On Home a part with nothing in it folds away. Here it is a block of the page, which one may want to take out: it says so in a line. */}
        {none && settled && (
          <p className="kasten-home-part-none">
            <b>{label}</b> {none}
          </p>
        )}
      </div>
    </PlaceContext.Provider>
  );
}
