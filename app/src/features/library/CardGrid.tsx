import type { Hit, NoteStats } from "../../lib/vault/types";
import { matchesWords } from "./filters";
import { GroupBox } from "./GroupBox";
import { GroupHeading } from "./GroupHeading";
import type { Group } from "./groups";
import { LibraryCard } from "./LibraryCard";

export interface CardGridProps {
  /** The cards as drawn, in groups (one group with no heading when not grouped). */
  groups: readonly Group[];
  /** Whether the groups have headings, which fold them. */
  grouped: boolean;
  stats: ReadonlyMap<string, NoteStats> | null;
  hits: ReadonlyMap<string, Hit> | null;
  words: readonly string[];
  tagColors: Record<string, string>;
  /** Notes with agent writing to review. */
  marked: ReadonlySet<string>;
}

/** Cards in responsive columns, Heptabase style, under foldable headings when
 * grouped. It stands in a RowList, which has the keys and the clicks. */
export function CardGrid({ groups, grouped, stats, hits, words, tagColors, marked }: CardGridProps) {
  const cardsOf = (group: Group) => (
    <div role="presentation" className="kasten-library-grid">
      {group.rows.map((row) => {
        const hit = hits?.get(row.path);
        // Cards found only in their full text show where the words are.
        const snippet = hit?.snippet && !matchesWords(row, words) ? hit.snippet : null;
        return <LibraryCard key={row.path} row={row} stats={stats?.get(row.path)} snippet={snippet} words={words} tagColors={tagColors} marked={marked.has(row.path)} />;
      })}
    </div>
  );
  if (!grouped) return groups.map((group) => <div key={group.key} role="presentation">{cardsOf(group)}</div>);
  return (
    <div role="presentation" className="space-y-6">
      {groups.map((group) => (
        <GroupBox key={group.key} open={!group.folded} label={group.label}>
          <div className="mb-2">
            <GroupHeading group={group} tagColors={tagColors} />
          </div>
          {!group.folded && group.rows.length > 0 && cardsOf(group)}
        </GroupBox>
      ))}
    </div>
  );
}
