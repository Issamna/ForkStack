import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import LoadError from "../components/LoadError";
import PublicHeader from "../components/PublicHeader";
import RecipeView, { useServings } from "../components/RecipeView";
import { usePublicRecipe } from "../components/usePublicRecipe";
import { api } from "../lib/api";
import { SignUpButton, useAuth } from "../lib/auth";
import { appUrl } from "../lib/paths";
import type { Recipe } from "../lib/types";
import { useLoad } from "../lib/useLoad";

/** The source address as a link target and a host name, if it is a web address. */
function sourceOf(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return { href: parsed.href, host: parsed.hostname };
  } catch {
    return null;
  }
}

/**
 * A recipe anyone can open at /r/:id, signed in or not. With `sample`, the same
 * view of the recipe bundled with the app, at /sample.
 */
export default function PublicRecipePage({ sample = false }: { sample?: boolean }) {
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isLoaded, isSignedIn, userId } = useAuth();

  const recipeLoad = usePublicRecipe(params.id ?? "", sample);
  const recipe = recipeLoad.data;
  const id = recipe?.recipe_id ?? params.id ?? "";
  const [servings, setServings] = useServings(recipe);

  // Signed in, the caller's own view of the recipe says whether it is theirs or
  // already saved. A failure here only means the Save button shows.
  // The result carries the key it was fetched for, so a result from before
  // sign-in finished loading is never taken for the signed-in one.
  const lookupKey = `${params.id}:${isSignedIn ? "in" : "out"}`;
  const mine = useLoad<{ key: string; recipe: Recipe | null }>(
    () =>
      (!sample && isSignedIn && params.id
        ? api.recipes.get(params.id).catch(() => null)
        : Promise.resolve(null)
      ).then((found) => ({ key: lookupKey, recipe: found })),
    [params.id, sample, isSignedIn],
  );
  const found = mine.data?.key === lookupKey ? mine.data.recipe : undefined;
  const relation =
    sample || (isLoaded && !isSignedIn)
      ? "none"
      : !isLoaded || found === undefined
        ? "loading"
        : !found
          ? "none"
          : found.owner_id === userId
            ? "owner"
            : found.saved
              ? "saved"
              : "none";

  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const wantsSave = !sample && searchParams.get("save") === "1";
  // Development runs effects twice; this keeps it to one save.
  const autoSaveStarted = useRef(false);

  function dropSaveParam() {
    if (!searchParams.has("save")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("save");
    setSearchParams(next, { replace: true });
  }

  function save() {
    if (saving || !id) return;
    setSaving(true);
    setSaveError("");
    api.recipes
      .save(id)
      .then(() => setJustSaved(true))
      .catch((e: Error) =>
        setSaveError(`Couldn’t save this recipe. ${e.message}`),
      )
      .finally(() => {
        setSaving(false);
        dropSaveParam();
      });
  }

  // Coming back from sign-up with ?save=1: save once, once we know it is not
  // already theirs or already saved.
  useEffect(() => {
    if (!wantsSave || !isSignedIn || autoSaveStarted.current) return;
    if (relation === "none") {
      autoSaveStarted.current = true;
      save();
    } else if (relation !== "loading") {
      autoSaveStarted.current = true;
      dropSaveParam();
    }
  }, [wantsSave, isSignedIn, relation]);

  const isSaved = relation === "saved" || justSaved;

  if (!recipe) {
    return (
      <div className="min-h-screen bg-paper">
        <PublicHeader />
        <div className="mx-auto max-w-6xl px-4 py-8">
          <div className="card-surface p-10 text-center">
            {recipeLoad.error ? (
              <LoadError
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
              <p className="meta">Loading recipe…</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const base = sample ? "/sample" : `/r/${id}`;
  const source = sourceOf(recipe.import_source_url);
  const meta = [
    recipe.total_time ? `${recipe.total_time} min` : null,
    `${recipe.ingredients.length} ingredients`,
  ]
    .filter(Boolean)
    .join(" · ");

  let saveAction;
  if (sample) {
    saveAction = (
      <SignUpButton mode="modal" fallbackRedirectUrl={appUrl("/recipes")}>
        <button className="pill-primary">Start free</button>
      </SignUpButton>
    );
  } else if (relation === "owner") {
    saveAction = (
      <Link to={`/recipes/${id}`} className="pill-outline">
        Open in my recipes
      </Link>
    );
  } else if (isSaved) {
    saveAction = null;
  } else if (isLoaded && !isSignedIn) {
    saveAction = (
      <SignUpButton mode="modal" forceRedirectUrl={appUrl(`/r/${id}?save=1`)}>
        <button className="pill-primary">Save</button>
      </SignUpButton>
    );
  } else {
    saveAction = (
      <button
        onClick={save}
        disabled={saving || relation === "loading"}
        className="pill-primary"
      >
        {saving ? "Saving…" : "Save"}
      </button>
    );
  }

  return (
    <div className="min-h-screen bg-paper">
      <PublicHeader />
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-[22px]">
        {!sample && (
          <Link to="/discover" className="meta no-print hover:text-terracotta">
            ‹ Public recipes
          </Link>
        )}

        <RecipeView
          recipe={recipe}
          servings={servings}
          onServingsChange={setServings}
          meta={meta}
          credit={
            sample ? (
              <p className="meta mt-1">
                From The Boston Cooking-School Cook Book by Fannie Merritt
                Farmer (1910). Public domain, via{" "}
                <a
                  href="https://www.gutenberg.org/ebooks/65061"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-terracotta"
                >
                  Project Gutenberg
                </a>
                .
              </p>
            ) : (
              source && (
                <p className="meta mt-1">
                  From{" "}
                  <a
                    href={source.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-terracotta"
                  >
                    {source.host}
                  </a>
                </p>
              )
            )
          }
          actions={
            <>
              <Link
                to={`${base}/cook${servings ? `?servings=${servings}` : ""}`}
                className="pill-outline"
              >
                Cook mode
              </Link>
              <button onClick={() => window.print()} className="pill-outline">
                Print
              </button>
              {saveAction}
            </>
          }
          note={
            <>
              {isSaved && (
                <p role="status" className="no-print mt-2 text-[13px] text-sage">
                  Saved to your recipes.{" "}
                  <Link to={`/recipes/${id}`} className="underline">
                    Open it
                  </Link>
                </p>
              )}
              {saveError && (
                <p role="alert" className="no-print mt-2 text-[12px] text-danger">
                  {saveError}
                </p>
              )}
            </>
          }
        />
      </div>
    </div>
  );
}
