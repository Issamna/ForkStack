import { useParams, useSearchParams } from "react-router-dom";
import CookView from "../components/CookView";
import LoadError from "../components/LoadError";
import { usePublicRecipe } from "../components/usePublicRecipe";
import { parseServings } from "../lib/quantity";

/**
 * Step-by-step cooking view of a public recipe, at /r/:id/cook, or of the
 * bundled sample, at /sample/cook. No sign-in needed.
 */
export default function PublicCookPage({ sample = false }: { sample?: boolean }) {
  const { id } = useParams();
  const recipeLoad = usePublicRecipe(id ?? "", sample);
  const recipe = recipeLoad.data;
  const [searchParams] = useSearchParams();
  const servings = parseServings(searchParams.get("servings"));

  if (!recipe) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-primary px-6">
        {recipeLoad.error ? (
          <LoadError
            dark
            message="We couldn’t load this recipe. Check your connection and try again."
            error={recipeLoad.error}
            onRetry={recipeLoad.retry}
            notFound={{
              message: "This recipe isn’t public, or it no longer exists.",
              to: "/discover",
              linkText: "Browse public recipes",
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
      backTo={sample ? "/sample" : `/r/${recipe.recipe_id}`}
    />
  );
}
