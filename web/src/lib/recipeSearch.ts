import type { Recipe } from "./types";

/**
 * Does a recipe match what was typed in the filter?
 *
 * Every word typed must appear in the title, a tag or an ingredient name
 * (case-insensitive). `reason` says where the words that are not in the title
 * were found, e.g. "Ingredient: chickpeas"; it is null when the title alone
 * matches, so the row needs no explanation.
 */
export function matchRecipe(
  recipe: Recipe,
  query: string,
): { matches: boolean; reason: string | null } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { matches: true, reason: null };

  const title = recipe.title.toLowerCase();
  const tags = recipe.recipe_tags ?? [];
  const ingredients = recipe.ingredients.map((i) => i.name);

  const reasons: string[] = [];
  for (const word of words) {
    if (title.includes(word)) continue;
    const tag = tags.find((t) => t.toLowerCase().includes(word));
    if (tag) {
      reasons.push(`Tag: ${tag}`);
      continue;
    }
    const ingredient = ingredients.find((n) => n.toLowerCase().includes(word));
    if (ingredient) {
      reasons.push(`Ingredient: ${ingredient}`);
      continue;
    }
    return { matches: false, reason: null };
  }
  return {
    matches: true,
    reason: reasons.length ? [...new Set(reasons)].join(" · ") : null,
  };
}
