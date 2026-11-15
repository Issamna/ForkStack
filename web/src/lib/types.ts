export interface Ingredient {
  name: string;
  quantity: string;
  measurement_type: string;
  /**
   * Derived by the server from `quantity` and `measurement_type` on every save,
   * so the form never sends them. `amount_max` is set only for ranges; `unit` is
   * one of the server's known units, or "" when the typed unit isn't recognised.
   * Absent or null on a recipe that has not been saved since they were added.
   */
  amount?: number | null;
  amount_max?: number | null;
  unit?: string | null;
}

export interface InstructionStep {
  step_number: number;
  text: string;
  /**
   * Indices into the recipe's ingredients that this step uses.
   * `null`/absent = never curated, so readers fall back to suggesting from the
   * step text. An empty array means "deliberately none".
   */
  ingredients?: number[] | null;
  /**
   * Timer length in seconds. Absent/null = never set, so readers parse the
   * step text; 0 = deliberately no timer.
   */
  duration_seconds?: number | null;
}

export interface Recipe {
  recipe_id: string;
  title: string;
  ingredients: Ingredient[];
  instructions: InstructionStep[];
  /** Public: anyone can see it, with or without an account. */
  is_shareable: boolean;
  /** Left out (null) for another user's recipe. */
  owner_id?: string | null;
  import_source_url?: string;
  recipe_tags?: string[];
  servings?: number | null;
  /** Total time in minutes. Often absent — always render conditionally. */
  total_time?: number | null;
  /** S3 object key of an uploaded photo; null means use a placeholder. */
  image_key?: string | null;
  /** Short-lived presigned URL, minted per response. Never send this back. */
  image_url?: string | null;
  /** Another user's public recipe the caller saved. Response-only. */
  saved?: boolean;
}

/** A public recipe as anyone sees it, signed in or not. No owner. */
export type PublicRecipe = Pick<
  Recipe,
  | "recipe_id"
  | "title"
  | "ingredients"
  | "instructions"
  | "recipe_tags"
  | "servings"
  | "total_time"
  | "import_source_url"
  | "image_url"
>;

/** One row of the public list. */
export type PublicRecipeSummary = Pick<
  Recipe,
  "recipe_id" | "title" | "recipe_tags" | "servings" | "total_time" | "image_url"
>;

/**
 * What the import routes return. `structured` was read from the page's own
 * recipe data; `heuristic` is a best guess from a page that has none; `text`
 * came from pasted text.
 */
export interface ParsedRecipe extends Omit<Recipe, "recipe_id" | "owner_id"> {
  source: "structured" | "heuristic" | "text";
}

export interface PhotoUpload {
  image_key: string;
  url: string;
  fields: Record<string, string>;
}

export interface MealEntry {
  id: string;
  recipe_id?: string | null;
  title: string;
  tags?: string[];
  day?: string | null;
  meal?: string | null;
  who?: string | null;
  eat_out: boolean;
  servings?: number | null;
}

export interface ShoppingItem {
  name: string;
  unit: string;
  quantity: string;
  sources: string[];
  checked: boolean;
  custom?: boolean;
  removed?: boolean;
  category?: string;
}

export interface MealPlan {
  week: string;
  entries: MealEntry[];
  /** Counts saves of this week; sent back with a save to detect another tab's. */
  version: number;
}

export interface ShoppingList {
  week: string;
  items: ShoppingItem[];
  version: number;
}

export interface Tag {
  id: string;
  name: string;
}
