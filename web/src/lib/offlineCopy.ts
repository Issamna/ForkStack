import { ApiError } from "./api";
import type { Recipe, ShoppingItem } from "./types";

/**
 * A read-only copy of the last shopping list and the last opened recipe, kept
 * in localStorage so they can still be read when the connection is down. It is
 * only ever what the server last sent: changes that have not been saved yet
 * are not stored here.
 *
 * Keys include the user id, so two accounts on one device never see each
 * other's data. Storage can be full, blocked or empty, so every read and write
 * is wrapped and a failure just means there is no copy.
 */

const PREFIX = "forkstack.offline.";
const listKey = (userId: string) => `${PREFIX}list.${userId}`;
const recipeKey = (userId: string) => `${PREFIX}recipe.${userId}`;

export interface StoredList {
  week: string;
  items: ShoppingItem[];
  /** The server's version of the week when the copy was taken. */
  version: number;
  /** When the copy was taken, as epoch milliseconds. */
  savedAt: number;
}

export interface StoredRecipe {
  recipe: Recipe;
  savedAt: number;
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage is full or blocked: there will be no offline copy */
  }
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storeList(
  userId: string | null,
  list: { week: string; items: ShoppingItem[]; version: number },
): void {
  if (!userId) return;
  write(listKey(userId), { ...list, savedAt: Date.now() });
}

/** The stored list, if it is for `week`. */
export function readList(
  userId: string | null,
  week: string,
): StoredList | null {
  if (!userId) return null;
  const v = read(listKey(userId)) as Partial<StoredList> | null;
  if (
    !v ||
    v.week !== week ||
    !Array.isArray(v.items) ||
    typeof v.version !== "number" ||
    typeof v.savedAt !== "number"
  ) {
    return null;
  }
  return v as StoredList;
}

/** Keeps one recipe: the newest one opened replaces the last. */
export function storeRecipe(userId: string | null, recipe: Recipe): void {
  if (!userId) return;
  write(recipeKey(userId), { recipe, savedAt: Date.now() });
}

/** The stored recipe, if it is the one with `id`. */
export function readRecipe(
  userId: string | null,
  id: string | undefined,
): StoredRecipe | null {
  if (!userId || !id) return null;
  const v = read(recipeKey(userId)) as Partial<StoredRecipe> | null;
  if (
    !v ||
    typeof v.savedAt !== "number" ||
    !v.recipe ||
    v.recipe.recipe_id !== id
  ) {
    return null;
  }
  return v as StoredRecipe;
}

/** Removes every stored copy, for every user on this browser. */
export function clearOfflineCopies(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* nothing to clear if storage is blocked */
  }
}

/**
 * True when a request failed because it never reached the server. `api.ts`
 * turns every response the server sent, including 4xx and 5xx, into an
 * `ApiError`; what is left is `fetch` itself rejecting (a TypeError) or the
 * session token not being fetchable. A body that is not JSON is a
 * SyntaxError and is a server fault, not a lost connection.
 */
export function isNetworkError(err: unknown): boolean {
  return !(err instanceof ApiError) && !(err instanceof SyntaxError);
}

/** "6:42 PM", or with the weekday when the copy is not from today. */
export function formatSavedAt(savedAt: number): string {
  const d = new Date(savedAt);
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(
    [],
    sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { weekday: "short", hour: "numeric", minute: "2-digit" },
  );
}
