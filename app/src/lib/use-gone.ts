import { useCallback, useEffect, useRef } from "react";

/** Asks, after a long wait, whether the component that started it has gone: then what came of it is told some other way. */
export function useGone(): () => boolean {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return useCallback(() => gone.current, []);
}
