// Asks a view to show a spot once it is open: a board to bring a card or a
// section into view, a diagram to bring a box. The request waits here until
// the view that was asked for takes it; one left waiting too long goes stale
// and is dropped.

import { create } from "zustand";

import type { ThingPlace } from "../../lib/vault/types";

export interface BoardNodeRequest {
  path: string;
  /** The node's id on the board. */
  node: string;
  at: number;
}

export interface DiagramPlaceRequest {
  path: string;
  place: ThingPlace;
  at: number;
}

/** How long a request waits for its view. */
export const REQUEST_STALE_MS = 10_000;

export const usePlaceRequests = create<{ board: BoardNodeRequest | null; diagram: DiagramPlaceRequest | null }>(() => ({ board: null, diagram: null }));

/** Asks the board at `path` to bring `node` into view and select it. */
export function requestBoardNode(path: string, node: string): void {
  usePlaceRequests.setState({ board: { path, node, at: Date.now() } });
}

/** Takes the request for the board at `path`, if one is waiting and fresh. */
export function takeBoardNode(path: string, now = Date.now()): BoardNodeRequest | null {
  const request = usePlaceRequests.getState().board;
  if (!request || request.path !== path) return null;
  usePlaceRequests.setState({ board: null });
  return now - request.at > REQUEST_STALE_MS ? null : request;
}

/** An editor that is still to be started takes longer than a board. */
const EDITOR_STALE_MS = 30_000;

/** Asks the diagram at `path` to bring a place on one of its pages into view. */
export function requestDiagramPlace(path: string, place: ThingPlace): void {
  usePlaceRequests.setState({ diagram: { path, place, at: Date.now() } });
}

/** Takes the request for the diagram at `path`, if one is waiting and fresh. */
export function takeDiagramPlace(path: string, now = Date.now()): ThingPlace | null {
  const request = usePlaceRequests.getState().diagram;
  if (!request || request.path !== path) return null;
  usePlaceRequests.setState({ diagram: null });
  return now - request.at > EDITOR_STALE_MS ? null : request.place;
}
