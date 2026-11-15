import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import LoadError from "../components/LoadError";
import Modal from "../components/Modal";
import OfflineNotice from "../components/OfflineNotice";
import PlanDialog from "../components/PlanDialog";
import RecipeView, {
  publicRecipeUrl,
  sourceHost,
  useServings,
} from "../components/RecipeView";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { isNetworkError, readRecipe, storeRecipe } from "../lib/offlineCopy";
import { useLoad } from "../lib/useLoad";
import { normalizeName, scaledIngredientQuantity, servingsFactor } from "../lib/quantity";
import type { MealEntry, ShoppingItem } from "../lib/types";
import { currentWeekIso, dayChip } from "../lib/week";

export default function RecipeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { userId } = useAuth();
  const weekIso = useMemo(currentWeekIso, []);

  const recipeLoad = useLoad(() => api.recipes.get(id ?? ""), [id]);
  // When the load failed because the connection is down (not because the
  // server refused), show the last recipe opened, if it is this one.
  const stored = useMemo(
    () =>
      recipeLoad.error && isNetworkError(recipeLoad.error)
        ? readRecipe(userId, id)
        : null,
    [recipeLoad.error, userId, id],
  );
  const recipe = recipeLoad.data ?? stored?.recipe;
  const { data: loaded, retry: retryLoad } = recipeLoad;
  useEffect(() => {
    if (loaded) storeRecipe(userId, loaded);
  }, [loaded, userId]);
  useEffect(() => {
    if (!stored) return;
    const onOnline = () => retryLoad();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [stored, retryLoad]);
  const [showConfirm, setShowConfirm] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [savedChoice, setSavedChoice] = useState<{
    id: string;
    saved: boolean;
  } | null>(null);
  const [savingChange, setSavingChange] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [linkCopied, setLinkCopied] = useState<"" | "yes" | "failed">("");
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState("");
  const [pdfError, setPdfError] = useState(false);

  const [servings, setServings] = useServings(recipe);
  const [planEntries, setPlanEntries] = useState<MealEntry[]>([]);
  const [listItems, setListItems] = useState<ShoppingItem[]>([]);
  const [addingRest, setAddingRest] = useState(false);

  useEffect(() => {
    api.mealPlan
      .get(weekIso)
      .then((r) => setPlanEntries(r.entries || []))
      .catch(() => setPlanEntries([]));
    api.shoppingList
      .get(weekIso)
      .then((r) => setListItems(r.items || []))
      .catch(() => setListItems([]));
  }, [weekIso]);

  // Quantities are scaled by however far the stepper is from the recipe's own
  // serving count; without a base there is nothing to scale against.
  const factor = servingsFactor(recipe?.servings, servings);

  const onList = useMemo(
    () =>
      new Set(
        listItems.filter((i) => !i.removed).map((i) => normalizeName(i.name)),
      ),
    [listItems],
  );
  const missing = useMemo(
    () =>
      recipe
        ? recipe.ingredients.filter((i) => !onList.has(normalizeName(i.name)))
        : [],
    [recipe, onList],
  );

  if (!recipe) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="card-surface p-10 text-center">
          {recipeLoad.error ? (
            <LoadError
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
            <p className="meta">Loading recipe…</p>
          )}
        </div>
      </div>
    );
  }

  const isOwner = recipe.owner_id === userId;
  // Someone else's public recipe: the server leaves the owner out.
  const isOthers = !recipe.owner_id;
  const isSaved =
    savedChoice?.id === recipe.recipe_id
      ? savedChoice.saved
      : (recipe.saved ?? false);
  const plannedEntry = planEntries.find((e) => e.recipe_id === recipe.recipe_id);
  const meta = [
    recipe.total_time ? `${recipe.total_time} min` : null,
    `${recipe.ingredients.length} ingredients`,
    sourceHost(recipe.import_source_url)
      ? `imported from ${sourceHost(recipe.import_source_url)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function downloadPdf() {
    if (!recipe || downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfMessage("Preparing PDF…");
    setPdfError(false);
    api.recipes
      .pdf(recipe.recipe_id)
      .then((res) => {
        const binary = atob(res.content_base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const url = URL.createObjectURL(
          new Blob([bytes], { type: "application/pdf" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename;
        a.click();
        URL.revokeObjectURL(url);
        setPdfMessage(`Downloaded ${res.filename}`);
        setPdfError(false);
        setTimeout(() => setPdfMessage(""), 4000);
      })
      .catch(() => {
        setPdfMessage("Couldn't generate the PDF. Please try again.");
        setPdfError(true);
      })
      .finally(() => setDownloadingPdf(false));
  }

  function confirmDelete() {
    if (!recipe) return;
    api.recipes.remove(recipe.recipe_id).then(() => navigate("/recipes"));
  }

  function changeSaved(save: boolean) {
    if (!recipe || savingChange) return;
    setSavingChange(true);
    setSaveError("");
    const request = save
      ? api.recipes.save(recipe.recipe_id)
      : api.recipes.unsave(recipe.recipe_id);
    request
      .then(() => setSavedChoice({ id: recipe.recipe_id, saved: save }))
      .catch((e: Error) =>
        setSaveError(
          `Couldn't ${save ? "save" : "remove"} this recipe. ${e.message}`,
        ),
      )
      .finally(() => setSavingChange(false));
  }

  /** Editing someone else's recipe: make the caller's own copy, then edit it. */
  function makeCopy() {
    if (!recipe || copying) return;
    setCopying(true);
    setCopyError("");
    api.recipes
      .copy(recipe.recipe_id)
      .then((created) => navigate(`/recipes/${created.recipe_id}/edit`))
      .catch((e: Error) => {
        setCopyError(`Couldn't make a copy. ${e.message}`);
        setCopying(false);
      });
  }

  function copyLink() {
    if (!recipe) return;
    navigator.clipboard
      .writeText(publicRecipeUrl(recipe.recipe_id))
      .then(() => setLinkCopied("yes"))
      .catch(() => setLinkCopied("failed"));
  }

  /** Append the ingredients this recipe needs that aren't on the list yet. */
  function addTheRest() {
    if (!recipe || addingRest || !missing.length) return;
    setAddingRest(true);
    const additions: ShoppingItem[] = missing.map((i) => ({
      name: i.name,
      unit: i.measurement_type || "",
      quantity: scaledIngredientQuantity(i, factor),
      sources: [recipe.title],
      checked: false,
      custom: true,
      removed: false,
    }));
    api.shoppingList
      .save(weekIso, [...listItems, ...additions])
      .then((res) => setListItems(res.items || []))
      .finally(() => setAddingRest(false));
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-[22px]">
      <Link to="/recipes" className="meta hover:text-terracotta">
        ‹ Back to recipes
      </Link>

      {stored && !recipeLoad.data && (
        <OfflineNotice
          what="recipe"
          savedAt={stored.savedAt}
          onRetry={recipeLoad.retry}
        >
          Changes need a connection.
        </OfflineNotice>
      )}

      <RecipeView
        recipe={recipe}
        servings={servings}
        onServingsChange={setServings}
        meta={meta}
        chips={
          plannedEntry && (
            <span className="rounded-pill border border-plan-line bg-plan-bg px-2.5 py-1 text-[12px] font-semibold text-sage">
              Planned {dayChip(plannedEntry.day) ?? "this week"}
            </span>
          )
        }
        actions={
          <>
            <button onClick={() => setPlanning(true)} className="pill-primary">
              Add to plan
            </button>
            <Link
              to={`/recipes/${recipe.recipe_id}/cook${
                servings ? `?servings=${servings}` : ""
              }`}
              className="pill-outline"
            >
              Cook mode
            </Link>
            {isOwner && (
              <Link
                to={`/recipes/${recipe.recipe_id}/edit`}
                className="pill-outline"
              >
                Edit
              </Link>
            )}
            {isOthers && (
              <button
                onClick={() => {
                  setCopyError("");
                  setConfirmCopy(true);
                }}
                className="pill-outline"
              >
                Edit
              </button>
            )}
            <button
              onClick={downloadPdf}
              disabled={downloadingPdf}
              className="pill-outline"
            >
              {downloadingPdf ? "Preparing…" : "Download PDF"}
            </button>
            {recipe.import_source_url && (
              <a
                href={recipe.import_source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="pill-outline"
              >
                Original ↗
              </a>
            )}
            {isOthers && (
              <button
                onClick={() => changeSaved(!isSaved)}
                disabled={savingChange}
                className={isSaved ? "pill-outline" : "pill-accent"}
              >
                {isSaved ? "Remove from my recipes" : "Save"}
              </button>
            )}
            {isOwner && (
              <button
                onClick={() => setShowConfirm(true)}
                className="pill-outline !text-muted-2"
              >
                Delete
              </button>
            )}
          </>
        }
        note={
          <>
            {pdfMessage && (
              <p
                className={`mt-2 text-[12px] ${
                  pdfError ? "text-danger" : "text-sage"
                }`}
              >
                {pdfMessage}
              </p>
            )}
            {saveError && (
              <p role="alert" className="mt-2 text-[12px] text-danger">
                {saveError}
              </p>
            )}
            {isOwner && recipe.is_shareable && (
              <div className="note-plan mt-3 flex flex-wrap items-center gap-2">
                <span className="font-semibold">Public link</span>
                <input
                  readOnly
                  value={publicRecipeUrl(recipe.recipe_id)}
                  aria-label="Public link"
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded border border-field bg-card px-2 py-1 text-[12px] text-primary"
                />
                <button
                  onClick={copyLink}
                  className="pill-outline px-3 py-1.5 text-[12px]"
                >
                  {linkCopied === "yes" ? "Copied" : "Copy"}
                </button>
                {linkCopied === "failed" && (
                  <span role="alert" className="w-full text-danger">
                    Couldn’t copy. Select the link and copy it by hand.
                  </span>
                )}
              </div>
            )}
          </>
        }
        ingredientsFooter={
          onList.size > 0 && (
            <div className="note-plan mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
              <span>
                {recipe.ingredients.length - missing.length} of{" "}
                {recipe.ingredients.length} already on this week’s list
              </span>
              {missing.length > 0 && (
                <button
                  onClick={addTheRest}
                  disabled={addingRest}
                  className="pill-accent px-3 py-1.5 text-[12px]"
                >
                  {addingRest ? "Adding…" : "Add the rest"}
                </button>
              )}
            </div>
          )
        }
      />

      {planning && (
        <PlanDialog
          recipe={recipe}
          servings={servings}
          weekIso={weekIso}
          onClose={() => setPlanning(false)}
          onAdded={setPlanEntries}
        />
      )}

      {confirmCopy && (
        <Modal
          labelledBy="copy-dialog-title"
          onClose={() => setConfirmCopy(false)}
          panelClassName="card-surface w-full max-w-sm p-6 text-center"
        >
          <h2
            id="copy-dialog-title"
            className="font-serif text-[20px] font-semibold text-primary"
          >
            Edit your own copy?
          </h2>
          <p className="meta mt-2">
            Editing makes your own copy. Changes the owner makes later won’t
            reach it.
          </p>
          {copyError && (
            <p role="alert" className="mt-3 text-[12px] text-danger">
              {copyError}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <button
              onClick={() => setConfirmCopy(false)}
              className="pill-outline"
            >
              Cancel
            </button>
            <button
              onClick={makeCopy}
              disabled={copying}
              className="pill-primary"
            >
              {copying ? "Copying…" : "Make a copy and edit"}
            </button>
          </div>
        </Modal>
      )}

      {showConfirm && (
        <Modal
          labelledBy="delete-dialog-title"
          onClose={() => setShowConfirm(false)}
          panelClassName="card-surface w-full max-w-sm border-danger-line bg-danger-bg p-6 text-center"
        >
          <h2
            id="delete-dialog-title"
            className="font-serif text-[20px] font-semibold text-danger"
          >
            Delete this recipe?
          </h2>
          <p className="meta mt-2">This action cannot be undone.</p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              onClick={() => setShowConfirm(false)}
              className="pill-outline"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                confirmDelete();
                setShowConfirm(false);
              }}
              className="rounded-pill border border-danger px-4 py-2 text-[13px] font-semibold text-danger transition hover:bg-danger hover:text-white"
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
