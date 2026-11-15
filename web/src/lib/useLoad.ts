import { useCallback, useEffect, useRef, useState } from "react";

export interface LoadState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  /** Run the request again, e.g. from a "Try again" button. */
  retry: () => void;
}

/**
 * Runs `load` on mount and whenever `deps` change, and says whether it worked.
 *
 * A failed request leaves `error` set and `data` undefined. Callers must show
 * that, not fall back to an empty list: an empty cookbook and a cookbook that
 * did not load look identical on screen.
 *
 * `load` is read through a ref, so callers can pass an inline function; only
 * `deps` decide when it runs again.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
): LoadState<T> {
  const [state, setState] = useState<Omit<LoadState<T>, "retry">>({
    data: undefined,
    loading: true,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    // A response for an earlier id, week or attempt must not land on a later one.
    let current = true;
    setState({ data: undefined, loading: true, error: null });
    loadRef.current().then(
      (data) => {
        if (current) setState({ data, loading: false, error: null });
      },
      (err: unknown) => {
        if (!current) return;
        const error = err instanceof Error ? err : new Error(String(err));
        setState({ data: undefined, loading: false, error });
      },
    );
    return () => {
      current = false;
    };
  }, [...deps, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
