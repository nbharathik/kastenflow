// The animation the keys are on, alive beside the list: Space opens it, and it follows the arrows.

import type { AnimationInfo } from "../../../lib/vault/animation-types";
import { Button, IconButton } from "../../../ui/Button";
import { Icon, type IconName } from "../../../ui/Icon";
import { howFrom, useWorkspace } from "../../workspace/store";
import { askForAnimation, openAnimationPanel, useAnimationDialog } from "../open";
import { VaultAnimation } from "../VaultAnimation";
import { lengthWords, type UsedPlace } from "./facts";

const ICONS: Record<UsedPlace["kind"], IconName> = { page: "page", deck: "present", board: "board", animation: "image" };

/** Opens a place that shows an animation; another animation opens in its panel. */
export function openPlace(place: UsedPlace, how?: Parameters<ReturnType<typeof useWorkspace.getState>["openPath"]>[1]): void {
  if (place.kind === "animation") openAnimationPanel(place.path);
  else useWorkspace.getState().openPath(place.path, how);
}

export function AnimationGlance({ info, places, onClose }: { info: AnimationInfo; places: readonly UsedPlace[] | null; onClose(): void }) {
  const { path, title, description, steps } = info;
  // The gallery and the panel play one of their own.
  const covered = useAnimationDialog((s) => s.dialog !== null);
  return (
    <aside aria-label={title} className="kasten-animation-glance">
      <div className="kasten-animation-glance-head">
        <h2>{title}</h2>
        <IconButton icon="close" size="sm" label="Close" onClick={onClose} />
      </div>
      <VaultAnimation key={path} path={path} still={covered} />
      {description && <p className="text-muted">{description}</p>}
      <p className="text-12 text-muted">
        {[lengthWords(steps), places?.length === 0 && "Not used yet"].filter(Boolean).join(" · ")}
      </p>
      {places && places.length > 0 && (
        <div role="group" aria-label="Used in" className="kasten-animation-glance-places">
          {places.map((place) => (
            <button key={place.path} type="button" onClick={(event) => openPlace(place, howFrom(event))}>
              <Icon name={ICONS[place.kind]} className="size-4 text-muted" />
              <span className="min-w-0 flex-1 truncate">{place.title}</span>
              {place.slides && place.slides.length > 0 && <span className="shrink-0 text-12 text-muted">slide {place.slides.join(", ")}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => openAnimationPanel(path)}>
          Edit
        </Button>
        <Button size="sm" tone="quiet" icon="sparkle" onClick={() => askForAnimation({ from: path })}>
          Change it
        </Button>
      </div>
    </aside>
  );
}
