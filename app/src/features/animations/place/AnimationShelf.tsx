// The vault's animations, where the Library shows them: a grid of stills with how long each is and where it is used. Enter opens its
// panel, Space shows it alive beside the list. Only the stills near the view are read, and only the one looked at runs.

import "./place.css";

import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";

import type { MenuEntry } from "../../../shell/menu-types";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { Icon, type IconName } from "../../../ui/Icon";
import { RowList } from "../../../ui/RowList";
import { EmptyState, ErrorState } from "../../../ui/States";
import { useListKeys } from "../../../ui/useListKeys";
import { askForAnimation, openAnimationGallery, openAnimationPanel } from "../open";
import { usePageTheme } from "../VaultAnimation";
import { copyAnimation, copyLink, trashAnimation } from "./actions";
import { AnimationGlance, openPlace } from "./AnimationGlance";
import { AnimationCard, useColumns } from "./Card";
import { hasWords, lengthWords, placesOf, usedWords } from "./facts";
import { useAnimations, useUses } from "./lists";

const SaveAnimation = lazy(() => import("../SaveAsDialog").then((m) => ({ default: m.SaveAnimation })));

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export function AnimationShelf({ query, onClear }: { query: string; onClear(): void }) {
  const { list, problem, again } = useAnimations();
  const uses = useUses(list);
  const theme = usePageTheme();
  const box = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);

  const shown = useMemo(() => (list ?? []).filter((one) => hasWords(query, one.title, one.description, one.path)), [list, query]);
  const rows = useMemo(() => shown.map((one) => one.path), [shown]);
  const byPath = useMemo(() => new Map(list?.map((one) => [one.path, one])), [list]);
  const columns = useColumns(box, shown.length > 0);
  const titleOf = (path: string) => byPath.get(path)?.title ?? path;
  const trash = (path: string) => void trashAnimation(path, titleOf(path), placesOf(uses?.[path]));

  const keys = useListKeys({
    rows,
    layout: "gallery",
    columns,
    main: true,
    peek,
    onPeek: setPeek,
    onOpen: (path) => openAnimationPanel(path),
    onMenu: (path, at) => setMenu({ path, ...at }),
    onNew: () => openAnimationGallery(),
    textOf: titleOf,
    actions: { trash: (paths) => paths.forEach(trash) },
  });
  const more = useCallback((path: string, button: HTMLElement) => {
    const at = button.getBoundingClientRect();
    setMenu({ path, x: at.left, y: at.bottom + 4 });
  }, []);

  const itemsOf = (path: string): MenuEntry[] => {
    const title = titleOf(path);
    const places = placesOf(uses?.[path]);
    const where: MenuEntry =
      places.length > 1
        ? { label: "Open where it is used", icon: icon("arrow-up-right"), submenu: places.map((place) => ({ id: place.path, label: place.title, onSelect: () => openPlace(place) })) }
        : { label: "Open where it is used", icon: icon("arrow-up-right"), disabled: places.length === 0, hint: uses && places.length === 0 ? "Not used yet" : undefined, onSelect: () => places[0] && openPlace(places[0]) };
    return [
      { label: "Open", icon: icon("open"), onSelect: () => openAnimationPanel(path) },
      where,
      { label: "Ask for a change…", icon: icon("sparkle"), onSelect: () => askForAnimation({ from: path }) },
      "divider",
      { label: "Save as…", icon: icon("download"), onSelect: () => setSaving(path) },
      { label: "Copy link", icon: icon("link"), onSelect: () => void copyLink(path, title) },
      { label: "Make a copy", icon: icon("copy"), onSelect: () => void copyAnimation(path, title) },
      "divider",
      { label: "Move to trash", icon: icon("trash"), danger: true, onSelect: () => trash(path) },
    ];
  };

  if (!list) return problem ? <ErrorState title="The animations could not be read" message={problem} onRetry={again} /> : null;
  if (list.length === 0) return <EmptyState icon="image" title="No animations yet" text="An animation is a picture that moves and that you can touch. Pages, decks and whiteboards can show it." action={{ label: "Choose one", run: () => openAnimationGallery() }} />;
  if (shown.length === 0) return <EmptyState icon="search" title="No animation matches" action={{ label: "Clear the search", run: onClear }} />;
  const beside = peek === null ? undefined : byPath.get(peek);
  return (
    <div ref={box} className="kasten-animation-shelf">
      <div className="kasten-animation-shelf-row">
        <RowList label="Animations" keys={keys} data-library-item="">
          <div role="presentation" className="kasten-animation-grid">
            {shown.map((one) => (
              <AnimationCard
                key={one.path}
                id={one.path}
                path={one.path}
                title={one.title}
                theme={theme}
                facts={lengthWords(one.steps)}
                used={uses ? usedWords(placesOf(uses[one.path])) : undefined}
                stale={!one.drawn}
                open={one.path === peek}
                actions={<IconButton icon="more" size="sm" label={`More for ${one.title}`} title="More" aria-haspopup="menu" onClick={(event) => more(one.path, event.currentTarget)} />}
              />
            ))}
          </div>
        </RowList>
        {beside && <AnimationGlance info={beside} places={uses && placesOf(uses[beside.path])} onClose={() => setPeek(null)} />}
      </div>
      {menu && <PointMenu x={menu.x} y={menu.y} label={`More for ${titleOf(menu.path)}`} items={itemsOf(menu.path)} onClose={() => setMenu(null)} />}
      {saving && (
        <Suspense fallback={null}>
          <SaveAnimation path={saving} onClose={() => setSaving(null)} />
        </Suspense>
      )}
    </div>
  );
}
