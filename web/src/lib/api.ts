import type {
  MealEntry,
  MealPlan,
  ParsedRecipe,
  PhotoUpload,
  PublicRecipe,
  PublicRecipeSummary,
  Recipe,
  ShoppingItem,
  ShoppingList,
  Tag,
} from "./types";
import { getAuthToken } from "./auth";

const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) ??
  "https://e6q9keyixh.execute-api.us-east-1.amazonaws.com/prod";

const generating = new Map<string, Promise<ShoppingList>>();

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Token comes from the auth façade, so mock auth works without Clerk loaded.
async function authHeader(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(await authHeader()),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail: string | undefined;
    try {
      detail = (await res.json())?.detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail || res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  recipes: {
    list: () => req<Recipe[]>("/recipes"),
    search: (title: string) =>
      req<Recipe[]>(`/recipes/search?title=${encodeURIComponent(title)}`),
    get: (id: string) => req<Recipe>(`/recipes/${id}`),
    create: (r: Omit<Recipe, "recipe_id">) =>
      req<Recipe>("/recipes", { method: "POST", body: JSON.stringify(r) }),
    update: (id: string, r: Omit<Recipe, "recipe_id">) =>
      req<Recipe>(`/recipes/${id}`, { method: "PUT", body: JSON.stringify(r) }),
    remove: (id: string) =>
      req<void>(`/recipes/${id}`, { method: "DELETE" }),
    // Another user's public recipe: keep it in the caller's list, take it off
    // again, or turn it into the caller's own copy.
    save: (id: string) =>
      req<Recipe>(`/recipes/${id}/save`, { method: "POST", body: "{}" }),
    unsave: (id: string) =>
      req<void>(`/recipes/${id}/save`, { method: "DELETE" }),
    copy: (id: string) =>
      req<Recipe>(`/recipes/${id}/copy`, { method: "POST", body: "{}" }),
    parseUrl: (url: string) =>
      req<ParsedRecipe>("/recipes/parse-url", {
        method: "POST",
        body: JSON.stringify({ url }),
      }),
    parseHtml: (url: string, html: string) =>
      req<ParsedRecipe>("/recipes/parse-html", {
        method: "POST",
        body: JSON.stringify({ url, html }),
      }),
    parseText: (text: string) =>
      req<ParsedRecipe>("/recipes/parse-text", {
        method: "POST",
        body: JSON.stringify({ text }),
      }),
    pdf: (id: string) =>
      req<{ filename: string; content_base64: string }>(`/recipes/${id}/pdf`),
    photoUpload: (contentType: string) =>
      req<PhotoUpload>("/recipes/photo-upload", {
        method: "POST",
        body: JSON.stringify({ content_type: contentType }),
      }),
    tags: () => req<Tag[]>("/tags"),
  },
  // No sign-in needed; the request layer sends no token when signed out.
  publicRecipes: {
    list: () => req<PublicRecipeSummary[]>("/public/recipes"),
    get: (id: string) => req<PublicRecipe>(`/public/recipes/${id}`),
  },
  mealPlan: {
    get: (week: string) => req<MealPlan>(`/meal-plan?week=${week}`),
    // `version` is the one last read; the server refuses (409) if the week was
    // saved elsewhere since. Left out, the save always goes through.
    save: (week: string, entries: MealEntry[], version?: number) =>
      req<MealPlan>(`/meal-plan?week=${week}`, {
        method: "PUT",
        body: JSON.stringify({ entries, version }),
      }),
  },
  shoppingList: {
    // Generating saves the week, so each one moves its version on. Two at the
    // same moment for one week (the page loading twice in development) share
    // one request, or the earlier response would carry a version the server
    // has already passed. (The server retries its own write on a collision.)
    generate: (week: string) => {
      const pending = generating.get(week);
      if (pending) return pending;
      const request = req<ShoppingList>(`/shopping-list/generate?week=${week}`, {
        method: "POST",
        body: "{}",
      }).finally(() => generating.delete(week));
      generating.set(week, request);
      return request;
    },
    get: (week: string) => req<ShoppingList>(`/shopping-list?week=${week}`),
    save: (week: string, items: ShoppingItem[], version?: number) =>
      req<ShoppingList>(`/shopping-list?week=${week}`, {
        method: "PUT",
        body: JSON.stringify({ items, version }),
      }),
  },
  users: {
    deleteMyData: () => req<void>("/users/me", { method: "DELETE" }),
  },
  feedback: {
    create: (type: "bug" | "feature", title: string, description: string) =>
      req<{ number: number; url: string }>("/feedback", {
        method: "POST",
        body: JSON.stringify({ type, title, description }),
      }),
  },
};
