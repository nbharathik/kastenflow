import type { ComponentType } from "react";

import type { FoundSlidesProps } from "./found-slides";
import type { DeckFind } from "./use-deck-find";

interface Props {
  find: DeckFind;
  /** The list of slides; without one there is nothing here. */
  slides?: ComponentType<FoundSlidesProps> | undefined;
  onPick?: FoundSlidesProps["onPick"];
}

/** The place under the decks for the single slides whose words fit: there while words are looked for. */
export function FoundPlace({ find, slides: Slides, onPick }: Props) {
  const query = find.words.trim();
  if (!Slides || query === "") return null;
  const { project } = find.filters;
  return <Slides query={query} {...(project ? { project } : {})} {...(onPick ? { onPick } : {})} />;
}
