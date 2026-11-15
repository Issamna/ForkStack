import { useParams, useSearchParams } from "react-router-dom";
import CookView from "../components/CookView";
import LoadError from "../components/LoadError";
import { api } from "../lib/api";
import { parseServings } from "../lib/quantity";
import { useLoad } from "../lib/useLoad";

/** Step-by-step cooking view of one of the signed-in user's recipes. */
export default function CookModePage() {
  const { id } = useParams();
  const recipeLoad = useLoad(() => api.recipes.get(id ?? ""), [id]);
  const recipe = recipeLoad.data;
  const [searchParams] = useSearchParams();
  const servings = parseServings(searchParams.get("servings"));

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

  return (
    <CookView
      recipe={recipe}
      servings={servings}
      backTo={`/recipes/${recipe.recipe_id}`}
    />
  );
}
