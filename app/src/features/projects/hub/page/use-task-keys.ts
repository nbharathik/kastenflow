// How the vault's task tag says status and day, for the actions on tasks.

import { useEffect, useMemo } from "react";

import { schemaOf } from "../../../panel/properties/schemas";
import { useTags } from "../../../tags/store";
import { taskKeys, TASK_TAG, type TaskKeys } from "../../tasks/model";

export function useTaskKeys(): TaskKeys {
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  return useMemo(() => taskKeys(schemaOf(schemas, TASK_TAG) ?? null), [schemas]);
}
