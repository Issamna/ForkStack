import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import LoadError from "../components/LoadError";
import Modal from "../components/Modal";
import { api } from "../lib/api";
import { parseServings, scaleQuantity, servingsFactor } from "../lib/quantity";
import type { Ingredient } from "../lib/types";
import { useLoad } from "../lib/useLoad";
import { suggestIngredientsForStep } from "../lib/steps";
import { formatClock, formatDuration, parseDuration } from "../lib/duration";
import { useTimers } from "../lib/useTimers";

/** The whole ingredient list, scaled; `highlight` marks what this step uses. */
function IngredientList({
  ingredients,
  factor,
  highlight,
  dark,
}: {
  ingredients: Ingredient[];
  factor: number;
  highlight: Set<number>;
  dark: boolean;
}) {
  return (
    <ul className="space-y-1">
      {ingredients.map((ing, i) => {
        const used = highlight.has(i);
        return (
          <li
            key={i}
            className={`rounded-tile px-2.5 py-1.5 text-[14px] ${
              used
                ? dark
                  ? "border border-accent bg-accent/25"
                  : "border border-plan-line bg-plan-bg"
                : "border border-transparent"
            }`}
          >
            <span className="font-semibold">
              {scaleQuantity(ing.quantity, factor)} {ing.measurement_type}
            </span>{" "}
            {ing.name}
            {used && <span className="sr-only"> (used in this step)</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Step-by-step cooking view. Full-bleed dark panel, one step at a time, sized
 * to be readable at arm's length with messy hands.
 */
export default function CookModePage() {
  const { id } = useParams();
  const recipeLoad = useLoad(() => api.recipes.get(id ?? ""), [id]);
  const recipe = recipeLoad.data;
  const [step, setStep] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [searchParams] = useSearchParams();
  const servings = parseServings(searchParams.get("servings"));
  const factor = servingsFactor(recipe?.servings, servings);

  // Don't let the screen sleep mid-recipe. Not supported everywhere, and the
  // lock is dropped by the browser on tab switch, so re-acquire on visibility.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    async function acquire() {
      try {
        lock = await navigator.wakeLock?.request("screen");
      } catch {
        /* denied or unsupported -- cook mode still works */
      }
    }
    function onVisible() {
      if (document.visibilityState === "visible" && !cancelled) acquire();
    }

    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);

  const steps = recipe?.instructions ?? [];
  const current = steps[step];
  const { timers, start, dismiss, remaining } = useTimers(id ?? "");

  // Whatever the editor stored, else read one out of the step text so recipes
  // nobody has curated still get a timer where the text says one.
  // null = never set, so read the text; 0 = the cook said no timer here.
  const stepSeconds = current
    ? (current.duration_seconds ?? parseDuration(current.text)) || null
    : null;

  // Prefer what the cook attached to this step in the editor; only guess from
  // the step text for recipes that were never curated.
  const stepIndices = useMemo(() => {
    if (!recipe || !current) return [];
    const saved = current.ingredients;
    const indices = saved ?? suggestIngredientsForStep(recipe.ingredients, current.text);
    return indices.filter((i) => recipe.ingredients[i]);
  }, [recipe, current]);
  const forThisStep = recipe ? stepIndices.map((i) => recipe.ingredients[i]) : [];
  const highlight = useMemo(() => new Set(stepIndices), [stepIndices]);

  if (!recipe) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-primary px-6">
        {recipeLoad.error ? (
          <LoadError
            dark
            message="We couldn't load this recipe. Check your connection and try again."
            error={recipeLoad.error}
            onRetry={recipeLoad.retry}
            notFound={{
              message: "We couldn't find that recipe.",
              to: "/recipes",
              linkText: "Back to recipes",
            }}
          />
        ) : (
          <p className="text-[14px] text-accent">Loading recipe…</p>
        )}
      </div>
    );
  }

  if (!steps.length) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-primary px-6 text-center">
        <p className="text-paper">This recipe has no steps to cook through.</p>
        <Link to={`/recipes/${recipe.recipe_id}`} className="pill-accent">
          Back to the recipe
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-primary px-5 pb-6 pt-4 text-paper">
      <header className="flex items-center justify-between">
        <Link
          to={`/recipes/${recipe.recipe_id}`}
          className="text-[14px] text-paper/80 hover:text-paper"
        >
          ‹ Recipe
        </Link>
        <span className="rounded-pill bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-primary">
          Cook mode
        </span>
      </header>

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col pt-8 min-[900px]:max-w-6xl min-[900px]:flex-row min-[900px]:gap-12">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-accent">
              Step {step + 1} of {steps.length}
            </p>
            <button
              onClick={() => setShowAll(true)}
              className="min-h-[44px] rounded-pill border border-accent/35 px-4 text-[13px] font-semibold transition hover:bg-paper/[0.08] min-[900px]:hidden"
            >
              All ingredients
            </button>
          </div>
          <h1 className="mt-1 font-serif text-[26px] font-semibold leading-tight">
            {recipe.title}
          </h1>

          <p className="mt-6 text-[21px] leading-[1.5] min-[900px]:text-[32px] min-[900px]:leading-[1.4]">
            {current.text}
          </p>

          {forThisStep.length > 0 && (
            <div className="mt-7 rounded-card min-[900px]:hidden border border-accent/35 bg-paper/[0.08] p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-accent">
                For this step
              </p>
              <ul className="mt-2 space-y-1">
                {forThisStep.map((i, n) => (
                  <li key={n} className="text-[14px]">
                    <span className="font-semibold">
                      {scaleQuantity(i.quantity, factor)} {i.measurement_type}
                    </span>{" "}
                    {i.name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stepSeconds != null && (
            <button
              onClick={() => start(`Step ${step + 1}`, stepSeconds)}
              className="mt-5 inline-flex items-center gap-2 self-start rounded-pill border border-accent/35 bg-paper/[0.08] px-4 py-2.5 text-[14px] font-semibold text-paper transition hover:bg-paper/[0.14]"
            >
              <span aria-hidden="true">⏱</span>
              Start {formatDuration(stepSeconds)} timer
            </button>
          )}

          <div className="mt-auto pt-8">
            {timers.length > 0 && (
              <ul className="mb-4 space-y-2">
                {timers.map((t) => {
                  const left = remaining(t);
                  return (
                    <li
                      key={t.id}
                      className={`flex items-center gap-3 rounded-card border px-3 py-2 ${
                        t.done
                          ? "animate-pulse border-accent bg-accent/25"
                          : "border-accent/35 bg-paper/[0.08]"
                      }`}
                    >
                      <span className="text-[13px] text-accent">{t.label}</span>
                      <span className="font-mono text-[18px] font-semibold tabular-nums">
                        {t.done ? "done" : formatClock(left)}
                      </span>
                      <span className="ml-auto">
                        <button
                          onClick={() => dismiss(t.id)}
                          aria-label={`Dismiss ${t.label} timer`}
                          className="rounded-pill border border-accent/35 px-3 py-1 text-[12px] font-semibold"
                        >
                          {t.done ? "Dismiss" : "Cancel"}
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0}
                aria-label="Previous step"
                className="h-14 w-16 flex-shrink-0 rounded-card border border-accent/35 text-[20px] transition disabled:opacity-30"
              >
                ‹
              </button>
              <button
                onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
                disabled={step >= steps.length - 1}
                className="h-14 flex-1 rounded-card bg-accent text-[15px] font-semibold text-primary transition disabled:opacity-30"
              >
                {step >= steps.length - 1 ? "Last step" : "Next step ›"}
              </button>
            </div>

            <div className="mt-4 flex gap-1.5">
              {steps.map((s, i) => (
                <span
                  key={s.step_number}
                  className={`h-1.5 flex-1 rounded-full transition ${
                    i <= step ? "bg-accent" : "bg-paper/20"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <aside
          aria-label="All ingredients"
          className="hidden w-[320px] flex-shrink-0 min-[900px]:block"
        >
          <div className="rounded-card border border-accent/35 bg-paper/[0.08] p-4">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-accent">
              Ingredients{servings ? ` · serves ${servings}` : ""}
            </h2>
            <div className="mt-3">
              <IngredientList
                ingredients={recipe.ingredients}
                factor={factor}
                highlight={highlight}
                dark
              />
            </div>
          </div>
        </aside>
      </div>

      {showAll && (
        <Modal
          labelledBy="all-ingredients-title"
          onClose={() => setShowAll(false)}
          overlayClassName="items-end"
          panelClassName="card-surface flex max-h-[85vh] w-full max-w-md flex-col p-5 text-textgray"
        >
          <h2
            id="all-ingredients-title"
            className="font-serif text-[20px] font-semibold text-primary"
          >
            All ingredients
          </h2>
          <p className="meta mt-0.5">
            {servings ? `Serves ${servings}` : recipe.title}
          </p>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
            <IngredientList
              ingredients={recipe.ingredients}
              factor={factor}
              highlight={highlight}
              dark={false}
            />
          </div>
          <button
            onClick={() => setShowAll(false)}
            className="pill-outline mt-4 h-11"
          >
            Close
          </button>
        </Modal>
      )}
    </div>
  );
}
