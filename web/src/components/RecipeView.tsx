import { useState, type ReactNode } from "react";
import ServingsStepper from "./ServingsStepper";
import { recipeImage } from "../lib/imageHelper";
import { scaledIngredientQuantity, servingsFactor } from "../lib/quantity";
import type { PublicRecipe } from "../lib/types";

/** The host of a recipe's source address, or null if it isn't a valid URL. */
export function sourceHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** The address anyone can open a public recipe at. */
export function publicRecipeUrl(id: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${window.location.origin}${base}/r/${id}`;
}

/**
 * The serving count shown on a recipe, starting at the recipe's own and reset
 * when a different recipe (or a fresh load of it) arrives.
 */
export function useServings(recipe: { servings?: number | null } | undefined) {
  const [servings, setServings] = useState<number | null>(null);
  const [seeded, setSeeded] = useState(recipe);
  if (recipe !== seeded) {
    setSeeded(recipe);
    if (recipe) setServings(recipe.servings ?? null);
  }
  return [servings, setServings] as const;
}

interface Props {
  recipe: PublicRecipe;
  servings: number | null;
  onServingsChange: (n: number) => void;
  /** The line under the title, e.g. "40 min · 10 ingredients". */
  meta: string;
  /** Under the meta line, e.g. where the recipe came from. */
  credit?: ReactNode;
  /** Extra chips before the tags, e.g. "Planned Mon". */
  chips?: ReactNode;
  /** Buttons and links in the hero. Hidden when printing. */
  actions?: ReactNode;
  /** Under the buttons: a status or an error. */
  note?: ReactNode;
  /** At the bottom of the ingredients card. */
  ingredientsFooter?: ReactNode;
}

/**
 * A recipe, read-only: hero, ingredients with a servings stepper, and method.
 * Rendered from a recipe object, so the signed-in recipe page and the public
 * pages show the same thing.
 */
export default function RecipeView({
  recipe,
  servings,
  onServingsChange,
  meta,
  credit,
  chips,
  actions,
  note,
  ingredientsFooter,
}: Props) {
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  // Quantities are scaled by however far the stepper is from the recipe's own
  // serving count; without a base there is nothing to scale against.
  const factor = servingsFactor(recipe.servings, servings);

  function toggle(i: number) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  return (
    <>
      {/* Hero */}
      <section className="card-surface mt-3 flex flex-col gap-5 p-4 sm:flex-row sm:p-5">
        <img
          src={recipeImage(recipe)}
          alt=""
          className="h-[230px] w-full flex-shrink-0 rounded-card bg-cardalt object-cover sm:w-[230px]"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="break-words font-serif text-[32px] font-semibold leading-[1.1] text-primary sm:text-[40px]">
            {recipe.title}
          </h1>
          <p className="meta mt-2">{meta}</p>
          {credit}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {chips}
            {recipe.recipe_tags?.map((t) => (
              <span key={t} className="chip-tag">
                {t}
              </span>
            ))}
          </div>

          {actions && (
            <div className="no-print mt-5 flex flex-wrap items-center gap-2 sm:mt-auto sm:pt-5">
              {actions}
            </div>
          )}
          {note}
        </div>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr]">
        {/* Ingredients */}
        <section className="card-surface flex flex-col p-4 sm:p-[18px]">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[20px] font-semibold text-primary">
              Ingredients
            </h2>
            {recipe.servings && servings != null && (
              <span className="no-print">
                <ServingsStepper
                  servings={servings}
                  onChange={onServingsChange}
                />
              </span>
            )}
          </div>

          <ul className="mt-3 space-y-0.5">
            {recipe.ingredients.map((ing, i) => (
              <li key={i}>
                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-tile px-1 py-2 transition hover:bg-paper sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={ticked.has(i)}
                    onChange={() => toggle(i)}
                    className="mt-0.5 h-[17px] w-[17px] flex-shrink-0 cursor-pointer accent-accent"
                  />
                  <span
                    className={`text-[14px] ${
                      ticked.has(i)
                        ? "text-muted-2 line-through"
                        : "text-textgray"
                    }`}
                  >
                    <span className="font-semibold text-primary">
                      {scaledIngredientQuantity(ing, factor)}{" "}
                      {ing.measurement_type}
                    </span>{" "}
                    {ing.name}
                  </span>
                </label>
              </li>
            ))}
          </ul>

          {ingredientsFooter}
        </section>

        {/* Method */}
        <section className="card-surface p-4 sm:p-[18px]">
          <h2 className="font-serif text-[20px] font-semibold text-primary">
            Method
          </h2>
          <ol className="mt-3 space-y-3.5">
            {recipe.instructions.map((step) => (
              <li key={step.step_number} className="flex gap-3.5">
                <span className="step-bubble h-[26px] w-[26px] text-[13px]">
                  {step.step_number}
                </span>
                <span className="text-[15px] leading-[1.65] text-textgray">
                  {step.text}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
