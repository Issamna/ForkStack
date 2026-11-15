import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

/** One key's (a week's) latest whole value, and where it stands with the server. */
interface Slot<V> {
  value: V;
  /** The server's version of this key as last read or saved; undefined if unknown. */
  version: number | undefined;
  /** Changes made so far. */
  changes: number;
  /** Changes covered by the newest request that succeeded. */
  saved: number;
  /** The value has changes no request has carried yet. */
  dirty: boolean;
  /** The newest request failed to reach the server and nothing has succeeded since. */
  failed: boolean;
  /** The server refused the save: the key was changed elsewhere. */
  conflict: boolean;
  /** Settles when the requests for this key have all finished. */
  running: Promise<boolean> | null;
  /** While above 0 no request is started for this key. */
  holds: number;
}

export interface Saver<V> {
  /** Record a change to `value` for `key` and send it. */
  save: (key: string, value: V) => void;
  /** Send whatever is unsent or failed. Resolves true if all of it was saved. */
  retry: () => Promise<boolean>;
  /** How many changes the server does not have yet because the network failed. */
  unsaved: number;
  /** Keys the server refused because they were changed in another tab or device. */
  conflicts: string[];
  /** A manual or automatic retry is in flight. */
  retrying: boolean;
  /** Counts every change; lets a caller tell whether the user edited meanwhile. */
  version: () => number;
  /**
   * Record the server's version of `key` after a load or a generate. Ignored
   * while the key has a request in flight or changes the server refused or
   * never received, so those are still checked against the version they were
   * made on.
   */
  sync: (key: string, version: number) => void;
  /**
   * Drop the key's unsaved changes and its conflict after the caller replaced
   * what is on screen with the server's copy at `version`.
   */
  resolve: (key: string, version: number) => void;
  /**
   * Wait for the key's requests to finish, then start no new ones until the
   * returned function is called. Null if the key has changes the server does
   * not have. Lets a caller change the key on the server without racing a save.
   */
  hold: (key: string) => Promise<(() => void) | null>;
}

/**
 * Saves whole values (a week's plan, a week's shopping list) and keeps hold of
 * any that fail. The change stays on screen with the caller; this hook counts
 * what the server is missing and retries it, on request and when the browser
 * comes back online.
 *
 * Each key has at most one request in flight. Changes made meanwhile are
 * coalesced into one request that goes out when the first returns, carrying the
 * version that response gave: the server rejects a save made on an old version,
 * so two quick changes must not both send the same one. Each request sends the
 * full value, so it carries every earlier change. `onSaved` is called only when
 * no newer change is waiting, so a response never overwrites what the user did
 * next.
 *
 * A 409 from the server is not a network failure and is never retried: the key
 * is listed in `conflicts` until the caller calls `resolve`.
 */
export function useSaver<V, R extends { version: number }>(
  send: (key: string, value: V, version: number | undefined) => Promise<R>,
  onSaved?: (key: string, result: R) => void,
): Saver<V> {
  const slots = useRef(new Map<string, Slot<V>>());
  const changes = useRef(0);
  const [unsaved, setUnsaved] = useState(0);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [retrying, setRetrying] = useState(false);

  const sendRef = useRef(send);
  sendRef.current = send;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const slotFor = useCallback((key: string, value?: V): Slot<V> => {
    let slot = slots.current.get(key);
    if (!slot) {
      slot = {
        value: value as V,
        version: undefined,
        changes: 0,
        saved: 0,
        dirty: false,
        failed: false,
        conflict: false,
        running: null,
        holds: 0,
      };
      slots.current.set(key, slot);
    }
    return slot;
  }, []);

  const publish = useCallback(() => {
    let n = 0;
    const refused: string[] = [];
    slots.current.forEach((s, key) => {
      if (s.conflict) refused.push(key);
      else if (s.failed) n += s.changes - s.saved;
    });
    setUnsaved(n);
    setConflicts((prev) =>
      prev.length === refused.length && prev.every((k, i) => k === refused[i])
        ? prev
        : refused,
    );
  }, []);

  const drain = useCallback(
    (key: string): Promise<boolean> => {
      const slot = slots.current.get(key);
      if (!slot) return Promise.resolve(true);
      if (slot.running) return slot.running;
      if (slot.conflict) return Promise.resolve(false);

      const run = async (): Promise<boolean> => {
        let ok = true;
        while (slot.dirty && !slot.conflict && slot.holds === 0) {
          slot.dirty = false;
          const covers = slot.changes;
          try {
            const result = await sendRef.current(key, slot.value, slot.version);
            slot.version = result.version;
            slot.saved = Math.max(slot.saved, covers);
            ok = true;
            // A newer change is waiting: it goes out next, and this response
            // must not replace it on screen.
            if (!slot.dirty) {
              slot.failed = false;
              publish();
              onSavedRef.current?.(key, result);
            }
          } catch (err) {
            slot.dirty = true;
            if (err instanceof ApiError && err.status === 409) {
              slot.conflict = true;
              slot.failed = false;
              publish();
              return false;
            }
            ok = false;
            // Nothing newer is waiting: stop and leave it for a retry.
            if (slot.changes === covers) {
              slot.failed = true;
              publish();
              break;
            }
          }
        }
        return ok && !slot.conflict;
      };

      const running = run().finally(() => {
        slot.running = null;
      });
      slot.running = running;
      return running;
    },
    [publish],
  );

  const save = useCallback(
    (key: string, value: V) => {
      changes.current += 1;
      const slot = slotFor(key, value);
      slot.value = value;
      slot.changes += 1;
      slot.dirty = true;
      // Keep the count honest while a failed slot is being resent.
      publish();
      void drain(key);
    },
    [slotFor, publish, drain],
  );

  const retry = useCallback(async () => {
    const keys = [...slots.current.entries()]
      .filter(([, s]) => !s.conflict && (s.failed || s.dirty || s.running))
      .map(([k]) => k);
    if (!keys.length) return true;
    setRetrying(true);
    try {
      const results = await Promise.all(keys.map(drain));
      return results.every(Boolean);
    } finally {
      setRetrying(false);
    }
  }, [drain]);

  const retryRef = useRef(retry);
  retryRef.current = retry;

  const sync = useCallback(
    (key: string, version: number) => {
      const slot = slotFor(key);
      if (slot.running || slot.failed || slot.conflict) return;
      slot.version = version;
    },
    [slotFor],
  );

  const resolve = useCallback(
    (key: string, version: number) => {
      const slot = slotFor(key);
      slot.version = version;
      slot.changes = 0;
      slot.saved = 0;
      slot.dirty = false;
      slot.failed = false;
      slot.conflict = false;
      publish();
    },
    [slotFor, publish],
  );

  const hold = useCallback(
    async (key: string) => {
      const slot = slotFor(key);
      while (slot.running) await slot.running;
      if (slot.failed || slot.conflict) return null;
      slot.holds += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        slot.holds -= 1;
        if (slot.holds === 0 && slot.dirty) void drain(key);
      };
    },
    [slotFor, drain],
  );

  // Back online: send whatever failed while the connection was down.
  useEffect(() => {
    if (unsaved === 0) return;
    const onOnline = () => void retryRef.current();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [unsaved]);

  // Leaving the page now would lose the changes the server does not have.
  const atRisk = unsaved > 0 || conflicts.length > 0;
  useEffect(() => {
    if (!atRisk) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [atRisk]);

  const version = useCallback(() => changes.current, []);

  return {
    save,
    retry,
    unsaved,
    conflicts,
    retrying,
    version,
    sync,
    resolve,
    hold,
  };
}
