// What Search says when there is nothing to list: before anything is typed,
// and when nothing was found, with what can be done then.

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";

export function NothingFound({ words, filtered, onClearFilters, onOld, onMeaning, onNew }: { words: string; filtered: boolean; onClearFilters(): void; onOld: (() => void) | null; onMeaning: (() => void) | null; onNew(): void }) {
  return (
    <div className="ui-state">
      <Icon name="search" className="ui-state-icon size-6" />
      <p className="ui-state-title">{words ? `Nothing found for “${words}”` : "No page fits these filters"}</p>
      <div className="kasten-search-ways">
        {filtered && <Button onClick={onClearFilters}>Take out the filters</Button>}
        {onOld && (
          <Button icon="history" onClick={onOld}>
            Search in old versions
          </Button>
        )}
        {onMeaning && (
          <Button icon="sparkle" onClick={onMeaning}>
            Search by meaning
          </Button>
        )}
        {words && (
          <Button icon="page-plus" onClick={onNew}>
            New page “{words.length > 40 ? `${words.slice(0, 39)}…` : words}”
          </Button>
        )}
      </div>
    </div>
  );
}
