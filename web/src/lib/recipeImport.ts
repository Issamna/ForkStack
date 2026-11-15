import { api } from "./api";
import type { Ingredient, InstructionStep, Recipe } from "./types";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_RECIPES = 500;

export type RecipeToCreate = Omit<Recipe, "recipe_id">;

/** A problem with the chosen file, worded for the person who chose it. */
export class ImportFileError extends Error {}

const NOT_AN_EXPORT =
  "That file is not a ForkStack export. Choose a file made by “Export recipes” on this page.";

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function int(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

/**
 * Keep only the fields the create route accepts. The export also carries
 * recipe_id, owner_id, image_key, image_url and saved; none of them are sent.
 * Imported recipes start Private.
 */
function toRecipe(raw: unknown, n: number): RecipeToCreate {
  const bad = (): never => {
    throw new ImportFileError(`${NOT_AN_EXPORT} (Problem found in recipe ${n}.)`);
  };
  if (!isObj(raw)) return bad();
  if (typeof raw.title !== "string" || !raw.title.trim()) return bad();
  if (!Array.isArray(raw.ingredients) || !Array.isArray(raw.instructions)) {
    return bad();
  }

  const ingredients: Ingredient[] = raw.ingredients.map((i) => {
    if (!isObj(i) || typeof i.name !== "string" || typeof i.quantity !== "string") {
      return bad();
    }
    return {
      name: i.name,
      quantity: i.quantity,
      measurement_type:
        typeof i.measurement_type === "string" ? i.measurement_type : "",
    };
  });

  const instructions: InstructionStep[] = raw.instructions.map((s, idx) => {
    if (!isObj(s) || typeof s.text !== "string") return bad();
    const step: InstructionStep = {
      step_number: int(s.step_number) ?? idx + 1,
      text: s.text,
    };
    const used = s.ingredients;
    if (
      Array.isArray(used) &&
      used.every((x) => {
        const k = int(x);
        return k !== null && k >= 0 && k < ingredients.length;
      })
    ) {
      step.ingredients = used as number[];
    }
    const secs = int(s.duration_seconds);
    if (secs !== null && secs >= 0 && secs <= 24 * 3600) {
      step.duration_seconds = secs;
    }
    return step;
  });

  const recipe: RecipeToCreate = {
    title: raw.title,
    ingredients,
    instructions,
    is_shareable: false,
    recipe_tags: Array.isArray(raw.recipe_tags)
      ? raw.recipe_tags.filter((t): t is string => typeof t === "string")
      : [],
    servings: int(raw.servings),
    total_time: int(raw.total_time),
  };
  if (
    typeof raw.import_source_url === "string" &&
    /^https?:\/\//.test(raw.import_source_url)
  ) {
    recipe.import_source_url = raw.import_source_url;
  }
  return recipe;
}

/** Read a chosen file and return the recipes in it, or throw ImportFileError. */
export async function readExport(file: File): Promise<RecipeToCreate[]> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new ImportFileError(
      "That file is larger than 2 MB. Split it into smaller files and import them one at a time.",
    );
  }
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new ImportFileError(NOT_AN_EXPORT);
  }
  if (!Array.isArray(data)) throw new ImportFileError(NOT_AN_EXPORT);
  if (!data.length) throw new ImportFileError("That file has no recipes in it.");
  if (data.length > MAX_IMPORT_RECIPES) {
    throw new ImportFileError(
      `That file has ${data.length} recipes. The limit is ${MAX_IMPORT_RECIPES} per file; split it and import the parts.`,
    );
  }
  return data.map((r, i) => toRecipe(r, i + 1));
}

/**
 * Create the recipes one at a time. A failure is recorded and the rest carry
 * on. Returns the titles that failed.
 */
export async function importRecipes(
  recipes: RecipeToCreate[],
  onProgress: (done: number, total: number) => void,
): Promise<string[]> {
  const failed: string[] = [];
  onProgress(0, recipes.length);
  for (let i = 0; i < recipes.length; i++) {
    try {
      await api.recipes.create(recipes[i]);
    } catch {
      failed.push(recipes[i].title);
    }
    onProgress(i + 1, recipes.length);
  }
  return failed;
}
