import type { TagSchema } from "../../lib/vault/types";

/** The properties a new task page starts with: the tag's first status, no day. */
export function taskProps(schema: TagSchema | undefined): Record<string, unknown> {
  const status = schema?.properties.find((p) => p.key === "status");
  if (status?.type === "select" && status.options.length > 0) return { status: status.options.find((o) => o.toLowerCase() === "todo") ?? status.options[0] };
  return { status: "Todo" };
}
