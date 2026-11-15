import { useCallback, useEffect, useRef, useState } from "react";

/** The latest whole value for one key (a week), and how much of it is saved. */
interface Slot<V> {
  value: V;
  /** Id of the newest request sent for this slot. */
  seq: number;
  /** Changes made so far. */
  changes: number;
  /** Changes covered by the newest request that succeeded. */
  saved: number;
  /** The newest request failed and nothing has succeeded since. */
  failed: boolean;
}

export interface Saver<V> {
  /** Record a change to `value` for `key` and send it. */
  save: (key: string, value: V) => void;
  /** Send every value that failed to save. Resolves true if all of them did. */
  retry: () => Promise<boolean>;
  /** How many changes the server does not have yet, 0 when all is saved. */
  unsaved: number;
  /** A manual or automatic retry is in flight. */
  retrying: boolean;
  /** Counts every change; lets a caller tell whether the user edited meanwhile. */
  version: () => number;
}

/**
 * Saves whole values (a week's plan, a week's shopping list) and keeps hold of
 * any that fail. The change stays on screen with the caller; this hook counts
 * what the server is missing and retries it, on request and when the browser
 * comes back online.
 *
 * Each save sends the full value, so the newest request always carries every
 * earlier change. Only the newest request for a key may decide the outcome:
 * an older one that fails is covered by the newer one, and an older one that
 * succeeds must not clear a newer failure. `onSaved` is called only for the
 * newest request, so a stale response never overwrites what the user did next.
 */
export function useSaver<V, R>(
  send: (key: string, value: V) => Promise<R>,
  onSaved?: (key: string, result: R) => void,
): Saver<V> {
  const slots = useRef(new Map<string, Slot<V>>());
  const changes = useRef(0);
  const [unsaved, setUnsaved] = useState(0);
  const [retrying, setRetrying] = useState(false);

  const sendRef = useRef(send);
  sendRef.current = send;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const countUnsaved = useCallback(() => {
    let n = 0;
    slots.current.forEach((s) => {
      if (s.failed) n += s.changes - s.saved;
    });
    return n;
  }, []);

  const flush = useCallback(
    (key: string): Promise<boolean> => {
      const slot = slots.current.get(key);
      if (!slot) return Promise.resolve(true);
      const seq = ++slot.seq;
      const covers = slot.changes;
      return sendRef.current(key, slot.value).then(
        (result) => {
          slot.saved = Math.max(slot.saved, covers);
          if (seq !== slot.seq) return true;
          slot.failed = false;
          setUnsaved(countUnsaved());
          onSavedRef.current?.(key, result);
          return true;
        },
        () => {
          if (seq !== slot.seq) return false;
          slot.failed = true;
          setUnsaved(countUnsaved());
          return false;
        },
      );
    },
    [countUnsaved],
  );

  const save = useCallback(
    (key: string, value: V) => {
      changes.current += 1;
      const slot = slots.current.get(key);
      if (slot) {
        slot.value = value;
        slot.changes += 1;
      } else {
        slots.current.set(key, {
          value,
          seq: 0,
          changes: 1,
          saved: 0,
          failed: false,
        });
      }
      // Keep the count honest while a failed slot is being resent.
      setUnsaved(countUnsaved());
      void flush(key);
    },
    [flush, countUnsaved],
  );

  const retry = useCallback(async () => {
    const keys = [...slots.current.entries()]
      .filter(([, s]) => s.failed)
      .map(([k]) => k);
    if (!keys.length) return true;
    setRetrying(true);
    try {
      const results = await Promise.all(keys.map(flush));
      return results.every(Boolean);
    } finally {
      setRetrying(false);
    }
  }, [flush]);

  const retryRef = useRef(retry);
  retryRef.current = retry;

  // Back online: send whatever failed while the connection was down.
  useEffect(() => {
    if (unsaved === 0) return;
    const onOnline = () => void retryRef.current();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [unsaved]);

  // Leaving the page now would lose the changes the server does not have.
  useEffect(() => {
    if (unsaved === 0) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [unsaved]);

  const version = useCallback(() => changes.current, []);

  return { save, retry, unsaved, retrying, version };
}
