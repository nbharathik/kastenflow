// Every automation in a line or two: its switch, its name, what it does in a
// sentence, how the last run went, when the next one is and what waits.

import { memo, useMemo, useState } from "react";

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { ErrorState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { useListKeys } from "../../ui/useListKeys";
import { FloatingMenu } from "../../shell/FloatingMenu";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { howFrom, useWorkspace } from "../workspace/store";
import { projectName, runNow, turnOff } from "./actions";
import type { Ask } from "./AutomationsView";
import { OnSwitch } from "./OnSwitch";
import { toneOf } from "./Runs";
import { Starters } from "./NewAutomation";
import type { Automation } from "./types";
import { loadAutomations } from "./useAutomations";
import { momentWords } from "./when";
import { sentence, STATE_WORDS } from "./words";

export function menuOf(automation: Automation, ask: Ask): MenuEntry[] {
  const { draft } = automation;
  return [
    ...(draft
      ? [
          { label: "Run now", icon: <Icon name="zap" className="size-4" />, onSelect: () => void runNow(automation) },
          { label: "Try it", icon: <Icon name="eye" className="size-4" />, onSelect: () => ask.tryOut(draft) },
          { label: "Edit", icon: <Icon name="edit" className="size-4" />, onSelect: () => ask.edit(automation) },
          "divider" as const,
        ]
      : []),
    { label: "Move to trash", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: () => ask.trash(automation) },
  ];
}

/** What stands under the name: why it cannot run, that it changed, or what it does. */
function Detail({ automation, ask }: { automation: Automation; ask: Ask }) {
  if (!automation.draft) return <span className="text-danger">This file cannot run: {automation.problem ?? "it could not be read"}</span>;
  if (automation.problem) return <span className="text-danger">{automation.problem}</span>;
  if (!automation.changed) return sentence(automation.draft, projectName);
  return (
    <>
      <span className="text-warning">Changed since you turned it on.</span>{" "}
      <button type="button" className="kasten-auto-link" onClick={() => ask.turnOn(automation)}>
        Look and turn on
      </button>
    </>
  );
}

function factsOf({ last, next, on, waiting }: Automation) {
  return [
    ...(last && last.state !== "waiting"
      ? [
          <span key="last" className={toneOf(last.state)}>
            {STATE_WORDS[last.state]}
            {last.state !== "running" && `, ${momentWords(last.started)}`}
          </span>,
        ]
      : []),
    ...(on && next !== null ? [<span key="next">Next run {momentWords(next)}</span>] : []),
    ...(waiting > 0 ? [<span key="waiting" className="text-warning">{`${waiting} ${waiting === 1 ? "waits" : "wait"} for you`}</span>] : []),
  ];
}

/** It starts by itself: turned on, and still what was turned on. */
export const isOn = ({ on, changed }: Automation): boolean => on && !changed;

/** Turning on is asked about first; turning off is not. */
export const press = (automation: Automation, ask: Ask): void => (isOn(automation) ? void turnOff(automation) : ask.turnOn(automation));

const AutomationRow = memo(function AutomationRow({ automation, ask }: { automation: Automation; ask: Ask }) {
  return (
    <Row
      id={automation.path}
      title={automation.title}
      className="kasten-auto-row"
      mark={automation.draft ? <OnSwitch inList title={automation.title} on={isOn(automation)} onPress={() => press(automation, ask)} /> : <Icon name="alert" className="size-4 text-danger" />}
      detail={<Detail automation={automation} ask={ask} />}
      facts={factsOf(automation)}
      actions={
        <Menu label={`More for ${automation.title}`} buttonClass="ui-icon-btn is-sm" items={menuOf(automation, ask)}>
          <Icon name="more" className="size-[15px]" />
        </Menu>
      }
    />
  );
});

export function AutomationList({ list, error, ask }: { list: Automation[] | null; error: string | null; ask: Ask }) {
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const rows = useMemo(() => (list ?? []).map((one) => one.path), [list]);
  const at = (id: string | undefined) => list?.find((one) => one.path === id);
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (id, event) => useWorkspace.getState().go({ view: "automations", path: id }, howFrom(event)),
    onTick: ([id]) => {
      const one = at(id);
      if (one?.draft) press(one, ask);
    },
    onNew: () => ask.make(),
    onMenu: (id, point) => setMenu({ id, ...point }),
    actions: {
      trash: ([id]) => {
        const one = at(id);
        if (one) ask.trash(one);
      },
    },
    textOf: (id) => at(id)?.title ?? "",
  });
  const pointed = at(menu?.id);

  return (
    <ViewFrame title="Automations" count={list?.length || undefined} actions={[{ id: "new", label: "New automation", icon: "plus", text: true, keys: "C", onSelect: () => ask.make() }]}>
      {error && !list ? (
        <ErrorState title="Your automations could not be read" message={error} onRetry={() => void loadAutomations()} />
      ) : !list ? (
        <Wait view label="Reading your automations" />
      ) : list.length === 0 ? (
        <section className="kasten-auto-empty" aria-labelledby="kasten-auto-empty">
          <h2 id="kasten-auto-empty">Let something happen by itself</h2>
          <p>At a time, or when a note gets a tag. Results wait for your look, and nothing starts until you turn it on.</p>
          <Starters onPick={ask.make} />
        </section>
      ) : (
        <>
          {error && (
            <p role="alert" className="kasten-auto-error">
              The list could not be read again: {error}{" "}
              <Button size="sm" onClick={() => void loadAutomations()}>
                Try again
              </Button>
            </p>
          )}
          <RowList label="Automations" keys={keys}>
            {list.map((automation) => (
              <AutomationRow key={automation.path} automation={automation} ask={ask} />
            ))}
          </RowList>
        </>
      )}
      {menu && pointed && <FloatingMenu label={pointed.title} items={menuOf(pointed, ask)} at={{ x: menu.x, y: menu.y }} firstFocused={false} onClose={() => setMenu(null)} />}
    </ViewFrame>
  );
}
