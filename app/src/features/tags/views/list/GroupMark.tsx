// What stands before a group's name: how far it is, for a status everybody
// knows, else a dot in the option's colour. Groups by anything else have none.

import type { TagSchema } from "../../../../lib/vault/types";
import { StatusMark } from "../../../../ui/StatusMark";
import { optionSwatch } from "../../../panel/properties/schemas";
import type { GroupSpec } from "../table/group";
import { markOf, type PageGroup } from "./groups";

export function GroupMark({ group: { id }, spec, schema }: { group: PageGroup; spec: GroupSpec; schema: TagSchema | null }) {
  const status = markOf(spec, id, schema);
  if (status) return <StatusMark status={status} label="" />;
  const chosen = spec.kind === "select" || spec.kind === "multi_select";
  return <span aria-hidden="true" className="kasten-group-dot" style={chosen && id !== null ? { background: optionSwatch(id, [...spec.options]).fg } : undefined} />;
}
