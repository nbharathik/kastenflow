// Skills: what the AI knows about how the person works, in three groups. Each
// row is an ordinary page tagged #skill, with a switch: on, and every
// assistant follows it; off, and none reads it.

import "./skills.css";

import { memo, useCallback, useMemo, useRef, useState } from "react";

import { howFromView, useWorkspace } from "../workspace/store";
import { dateOf, isoDay, nearDay } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import type { SkillKind } from "../../lib/vault/project-types";
import { PointMenu } from "../../shell/PointMenu";
import { selectEntry } from "../../shell/select-entry";
import type { MenuEntry } from "../../shell/Menu";
import { IconButton } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { PickAction, PickBar } from "../../ui/PickBar";
import { Row } from "../../ui/Row";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { EmptyState } from "../../ui/States";
import { useListField, useListKeys, useListState, type ListGroup, type ListKeys } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { openHistory } from "../panel/panel-store";
import { usePeek } from "../peek/store";
import { usePlaceState } from "../workspace/place-state";
import { usePrefs } from "../workspace/prefs";
import { undoMany } from "../workspace/undo-many";
import { stopSkills, switchSkills, trySkill } from "./changes";
import { FirstSkills } from "./FirstSkills";
import { filterSkills, forWords, KINDS, PLACE_NAMES, PLACES, skillsOf, type PlaceFor, type Skill } from "./model";
import { NewSkill } from "./NewSkill";
import { askSkill, keepDraft, useSkillAsk } from "./request";
import { saveSkillFile } from "./skill-file";
import { SkillSwitch } from "./SkillSwitch";
import { withoutPageEnding } from "../../lib/vault/note-name";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;
const FILTERS = [{ value: "all" as const, label: "All" }, ...PLACES.map((value) => ({ value, label: PLACE_NAMES[value] }))];
/** The height of a row with two lines (--row-two). */
const TWO = { comfortable: 64, compact: 54 };

const SkillRow = memo(function SkillRow({ skill, today, onMore }: { skill: Skill; today: string; onMore: (path: string, at: HTMLElement) => void }) {
  const day = isoDay(new Date(skill.modified));
  return (
    <Row
      id={skill.path}
      title={skill.title}
      detail={skill.about || "Nothing written yet"}
      className={`kasten-skill${skill.on ? "" : " is-off"}`}
      mark={<SkillSwitch title={skill.title} on={skill.on} onSwitch={(on) => void switchSkills([skill.path], on)} />}
      facts={[
        <span key="for">{forWords(skill.for)}</span>,
        <time key="changed" dateTime={day} title={`Changed ${dateOf(day).toLocaleDateString()}`}>
          {nearDay(day, today)}
        </time>,
      ]}
      actions={
        <>
          <IconButton icon="chat" size="sm" label={`Try ${skill.title} in the chat`} title="Try it" onClick={() => void trySkill(skill.path)} />
          <IconButton icon="more" size="sm" label={`More for ${skill.title}`} title="More" aria-haspopup="menu" onClick={(event) => onMore(skill.path, event.currentTarget)} />
        </>
      }
    />
  );
});

/** Several to the trash with one notice, or one with its own. */
async function trashSkills(paths: readonly string[]): Promise<void> {
  const { trash, toast } = useWorkspace.getState();
  if (paths.length === 1) return void (await trash(paths[0]!));
  const gone: string[] = [];
  for (const path of paths) {
    const trashed = await trash(path, true);
    if (trashed) gone.push(trashed);
  }
  if (gone.length === 0) return;
  toast(`Moved ${gone.length} skills to the trash`, {
    label: "Undo",
    run: undoMany(gone, { name: (path) => withoutPageEnding(path.split("/").pop()!), did: "restored", gone: "was already back", back: (path) => useWorkspace.getState().restore(path, () => {}) }),
  });
}

function Picked({ keys, skills }: { keys: ListKeys; skills: ReadonlyMap<string, Skill> }) {
  const count = useListState(keys, (s) => s.picked.size);
  const on = useListState(keys, (s) => [...s.picked].some((path) => !skills.get(path)?.on));
  return (
    <PickBar label="Picked skills" count={count} total={skills.size} onPickAll={keys.pickAll} onClear={keys.clear}>
      <PickAction label={on ? "Switch on" : "Switch off"} keys="S" onPress={() => void switchSkills(keys.subjects(), on)} />
      <PickAction label="Stop using as skills" onPress={() => void stopSkills(keys.subjects())} />
      <PickAction label="Trash" keys="Del" danger onPress={() => void trashSkills(keys.subjects())} />
    </PickBar>
  );
}

interface MenuAt {
  path: string;
  x: number;
  y: number;
}

export function SkillsView() {
  const notes = useWorkspace((s) => s.notes);
  const today = useToday();
  const density = usePrefs((s) => s.contentDensity);
  const ask = useSkillAsk((s) => s.ask);
  const peek = usePeek((s) => (s.peek?.mode === "side" ? s.peek.path : null));
  const [query, setQuery] = usePlaceState("query", "");
  const [place, setPlace] = usePlaceState<PlaceFor | "all">("for", "all");
  const [folded, setFolded] = usePlaceState<readonly string[]>("folded", []);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const tools = useRef<HTMLDivElement>(null);

  const all = useMemo(() => skillsOf(notes), [notes]);
  const shown = useMemo(() => filterSkills(all, place, query), [all, place, query]);
  const byPath = useMemo(() => new Map(shown.map((s) => [s.path, s])), [shown]);
  const filtered = place !== "all" || query.trim() !== "";
  const groups = useMemo<ListGroup[]>(
    () => KINDS.map(({ id }) => ({ id, folded: folded.includes(id), items: shown.filter((s) => s.kind === id).map((s) => s.path) })).filter((g) => !filtered || g.items.length > 0),
    [shown, folded, filtered],
  );

  const add = useCallback((near: string | null) => {
    const { draft } = useSkillAsk.getState();
    const kind = KINDS.find((k) => k.id === near)?.id ?? skillsOf(useWorkspace.getState().notes).find((s) => s.path === near)?.kind;
    // Words typed before are not touched; only an empty form takes the group's kind.
    if (kind && !draft.title && !draft.body) keepDraft({ ...draft, kind: kind as SkillKind });
    askSkill({ what: "write" });
  }, []);
  const more = useCallback((path: string, at: HTMLElement) => {
    const box = at.getBoundingClientRect();
    setMenu({ path, x: box.left, y: box.bottom + 4 });
  }, []);
  const keys = useListKeys({
    rows: groups,
    main: ask === null,
    pickable: true,
    peek,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFromView(event as MouseEvent)),
    onPeek: (path) => (path ? usePeek.getState().open(path, "side") : usePeek.getState().close()),
    onNew: add,
    onFilter: () => tools.current?.querySelector("input")?.focus(),
    onFold: (id, shut) => setFolded((was) => (shut ? [...was, id] : was.filter((g) => g !== id))),
    actions: {
      status: (paths) => void switchSkills(paths, paths.some((path) => !byPath.get(path)?.on)),
      trash: (paths) => void trashSkills(paths),
    },
    onMenu: (path, at) => setMenu({ path, ...at }),
    textOf: (path) => byPath.get(path)?.title ?? "",
  });
  const field = useListField(keys, "grid");

  const menuFor = (skill: Skill): MenuEntry[] => [
    { label: "Open", icon: icon("open"), onSelect: () => useWorkspace.getState().openPath(skill.path) },
    { label: "Open beside", icon: icon("peek-side"), onSelect: () => usePeek.getState().open(skill.path, "side") },
    { label: skill.on ? "Try it" : "Switch on and try it", icon: icon("chat"), onSelect: () => void trySkill(skill.path) },
    "divider",
    selectEntry(keys, skill.path),
    { label: skill.on ? "Switch off" : "Switch on", icon: icon("check"), onSelect: () => void switchSkills([skill.path], !skill.on) },
    {
      label: "See its history",
      icon: icon("history"),
      onSelect: () => {
        useWorkspace.getState().openPath(skill.path);
        openHistory();
      },
    },
    { label: "Save as a file", icon: icon("download"), onSelect: () => void saveSkillFile(skill) },
    { label: "Stop using as a skill", icon: icon("close"), onSelect: () => void stopSkills([skill.path]) },
    { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => void trashSkills([skill.path]) }] },
  ];
  const on = all.filter((s) => s.on).length;
  const open = menu && byPath.get(menu.path);

  return (
    <ViewFrame
      title="Skills"
      count={all.length || undefined}
      actions={[
        { id: "new", label: "New skill", icon: "plus", text: true, onSelect: () => askSkill({ what: "write" }) },
        { id: "ready", label: "Ready ones", icon: "gallery", onSelect: () => askSkill({ what: "ready" }) },
      ]}
    >
      {all.length === 0 ? (
        <FirstSkills />
      ) : (
        <>
          <div ref={tools} className="kasten-skills-bar">
            <SearchField value={query} onChange={setQuery} placeholder="Filter skills" input={field} />
            <Segmented label="What they are for" value={place} choices={FILTERS} onChange={setPlace} />
          </div>
          {shown.length === 0 && filtered ? (
            <EmptyState
              title="No skill fits"
              action={{
                label: "Show all",
                run: () => {
                  setQuery("");
                  setPlace("all");
                },
              }}
            />
          ) : (
            <RowList label="Skills" keys={keys} still={query !== ""}>
              {groups.map((group) => {
                const { name } = KINDS.find((k) => k.id === group.id)!;
                return (
                  <RowGroup key={group.id} id={group.id} name={name} onNew={add} newLabel="New skill">
                    <RowWindow ids={group.items} height={TWO[density]}>
                      {(path) => <SkillRow key={path} skill={byPath.get(path)!} today={today} onMore={more} />}
                    </RowWindow>
                  </RowGroup>
                );
              })}
            </RowList>
          )}
          <Picked keys={keys} skills={byPath} />
          <p className="kasten-skills-foot">
            {on === 0 ? "All are off: no AI follows any." : `${on} on. The chat and every agent you connect follow the same ones.`}
          </p>
        </>
      )}
      {open && <PointMenu label={`More for ${open.title}`} x={menu.x} y={menu.y} items={menuFor(open)} onClose={() => setMenu(null)} />}
      {ask && <NewSkill ask={ask} />}
    </ViewFrame>
  );
}
