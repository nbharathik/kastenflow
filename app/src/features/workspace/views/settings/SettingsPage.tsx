// The right pane of Settings: one group under its header, or, while a
// search is on, every group with a match, each showing only what was found.

import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { Button, IconButton } from "../../../../ui/Button";
import { ConfirmDialog } from "../../../../ui/ConfirmDialog";
import { Icon } from "../../../../ui/Icon";
import { HelpTip } from "./HelpTip";
import { GROUP_VIEWS } from "./groups";
import { GROUPS, groupById, type Found, type GroupId, type GroupInfo } from "./index";
import { drawn, useResets } from "./reset";
import { hasWords } from "./search";
import { IDLE, SettingsViewContext } from "./view";

interface HeaderProps {
  title: string;
  blurb: string;
  about?: string;
  /** Back to the list, in a narrow window. */
  onBack?: () => void;
  /** The heading, when the focus goes there. */
  heading?: RefObject<HTMLHeadingElement | null>;
  /** At the right of the title. */
  children?: ReactNode;
}

function Header({ title, blurb, about, onBack, heading, children }: HeaderProps) {
  return (
    <header className="kasten-set-head">
      {onBack && <IconButton icon="chevron-left" label="All settings" className="kasten-set-back" onClick={onBack} />}
      <div className="kasten-set-head-text">
        <div className="kasten-set-title-row">
          <h2 ref={heading} tabIndex={heading && -1} className="kasten-set-title">
            {title}
          </h2>
          {about && <HelpTip label={title}>{about}</HelpTip>}
          {children}
        </div>
        <p className="kasten-set-blurb">{blurb}</p>
      </div>
    </header>
  );
}

interface PageProps {
  flash: string | null;
  open(id: string): void;
}

/** One group: its header, with the way back to the usual while something in it differs, then what it has. */
export function GroupPage({ group, flash, open, onBack }: PageProps & { group: GroupId; onBack?: () => void }) {
  const { title, blurb, about } = groupById(group);
  const View = GROUP_VIEWS[group];
  const { way, all, labels } = useResets();
  const [asking, setAsking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reset = async () => {
    setAsking(false);
    // The button that asked goes when nothing differs any more: the focus is at the group's name before it does.
    await drawn();
    heading.current?.focus();
    await all();
  };
  const view = useMemo(() => ({ ...IDLE, group, flash, open, way }), [group, flash, open, way]);
  return (
    <SettingsViewContext.Provider value={view}>
      <div className="kasten-set-page" data-group={group}>
        <Header title={title} blurb={blurb} about={about} onBack={onBack} heading={heading}>
          {labels.length > 0 && (
            <Button size="sm" tone="quiet" icon="undo" aria-label="Reset this group" className="kasten-set-reset-all" onClick={() => setAsking(true)}>
              <span>
                Reset <span className="kasten-set-reset-more">this group</span>
              </span>
            </Button>
          )}
        </Header>
        <div className="kasten-set-content">
          <View />
        </div>
      </div>
      {asking && (
        <ConfirmDialog
          title={`Put ${title} back to the usual?`}
          confirm="Reset"
          onClose={() => setAsking(false)}
          onConfirm={() => void reset()}
        >
          <p>{labels.length === 1 ? "This goes back to how it comes:" : "These go back to how they come:"}</p>
          <ul className="kasten-set-resets">
            {labels.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </ConfirmDialog>
      )}
    </SettingsViewContext.Provider>
  );
}

/** The element id of a group's block of search results. */
export const resultsId = (group: GroupId) => `settings-results-${group}`;

/** What a search found, group by group, with the words marked. */
export function Results({ found, query, words, flash, open, onClear }: PageProps & { found: Found; query: string; words: readonly string[]; onClear(): void }) {
  // Groups named by the words come first, the rest in the navigation's order.
  const named = (g: GroupInfo) => hasWords(words, g.title);
  const groups = GROUPS.filter((g) => (found.byGroup.get(g.id) ?? 0) > 0).sort((a, b) => Number(named(b)) - Number(named(a)));
  // Settings, and shortcut commands found by name.
  const keys = found.commands?.length ?? 0;
  const settings = found.total - keys;
  const counted = [settings > 0 ? `${settings} ${settings === 1 ? "setting" : "settings"}` : "", keys > 0 ? `${keys} ${keys === 1 ? "shortcut" : "shortcuts"}` : ""].filter(Boolean).join(" and ");
  const blurb = found.total === 0 ? "Nothing found" : `${counted} in ${groups.length} ${groups.length === 1 ? "group" : "groups"}`;
  return (
    <div className="kasten-set-page" data-group="results">
      <Header title="Search results" blurb={blurb} />
      <div className="kasten-set-content">
        {found.total === 0 ? (
          <div className="kasten-set-empty" role="status">
            <p>No settings match “{query.trim()}”</p>
            <Button size="sm" icon="close" onClick={onClear}>
              Clear search
            </Button>
          </div>
        ) : (
          groups.map((g) => {
            const View = GROUP_VIEWS[g.id];
            return (
              <SettingsViewContext.Provider key={g.id} value={{ ...IDLE, group: g.id, words, matching: found.ids, flash, open }}>
                <section id={resultsId(g.id)} aria-label={`${g.title} results`} className="kasten-set-result">
                  <h3 className="kasten-set-result-head">
                    <Icon name={g.icon} className="size-4" />
                    {g.title}
                  </h3>
                  <View />
                </section>
              </SettingsViewContext.Provider>
            );
          })
        )}
      </div>
    </div>
  );
}
