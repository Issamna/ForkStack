import { useState } from "react";
import { api } from "../lib/api";
import type { MealEntry, Recipe } from "../lib/types";
import { ALL_DAYS, MEALS, mealLabel } from "../lib/week";
import Modal from "./Modal";

interface Props {
  recipe: Recipe;
  /** The serving count picked on the page; the recipe's own count if absent. */
  servings?: number | null;
  weekIso: string;
  onClose: () => void;
  /** Called with the week's entries after the save. */
  onAdded: (entries: MealEntry[]) => void;
}

/** Pick a day and meal, then add the recipe to this week's plan. */
export default function PlanDialog({
  recipe,
  servings,
  weekIso,
  onClose,
  onAdded,
}: Props) {
  const [day, setDay] = useState("");
  const [meal, setMeal] = useState("dinner");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setSaving(true);
    setError(null);
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36);
    const entry: MealEntry = {
      id,
      recipe_id: recipe.recipe_id,
      title: recipe.title,
      tags: recipe.recipe_tags || [],
      day: day || null,
      meal: meal || null,
      who: null,
      eat_out: false,
      servings: servings ?? recipe.servings ?? null,
    };
    try {
      // Read the plan again rather than trust a copy from page load: if that
      // read had failed, the copy is empty and saving it would erase the week.
      const current = await api.mealPlan.get(weekIso);
      const res = await api.mealPlan.save(weekIso, [
        ...(current.entries || []),
        entry,
      ]);
      onAdded(res.entries || []);
      onClose();
    } catch {
      setError(
        "We couldn't add this to your plan. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      labelledBy="plan-dialog-title"
      onClose={onClose}
      overlayClassName="items-end sm:items-center"
      panelClassName="card-surface w-full max-w-sm p-5"
    >
      <h2
        id="plan-dialog-title"
        className="font-serif text-[20px] font-semibold text-primary"
      >
        Add to plan
      </h2>
      <p className="meta mt-0.5 truncate">{recipe.title}</p>

      <label htmlFor="plan-day" className="eyebrow mt-4 block">
        Day
      </label>
      <select
        id="plan-day"
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className="form-input mt-1 w-full"
      >
        <option value="">Anytime this week</option>
        {ALL_DAYS.map((d) => (
          <option key={d.key} value={d.key}>
            {d.label}
          </option>
        ))}
      </select>

      <label htmlFor="plan-meal" className="eyebrow mt-3 block">
        Meal
      </label>
      <select
        id="plan-meal"
        value={meal}
        onChange={(e) => setMeal(e.target.value)}
        className="form-input mt-1 w-full"
      >
        {MEALS.map((m) => (
          <option key={m} value={m}>
            {mealLabel(m)}
          </option>
        ))}
      </select>

      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="pill-outline">
          Cancel
        </button>
        <button onClick={confirm} disabled={saving} className="pill-primary">
          {saving ? "Adding…" : "Add to plan"}
        </button>
      </div>
    </Modal>
  );
}
