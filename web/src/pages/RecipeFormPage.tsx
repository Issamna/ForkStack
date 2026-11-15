import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import BookmarkletLink from "../components/BookmarkletLink";
import LoadError from "../components/LoadError";
import { api, ApiError } from "../lib/api";
import { sharedUrl } from "../lib/browserImport";
import { useLoad } from "../lib/useLoad";
import { imageForTags } from "../lib/imageHelper";
import { ACCEPTED_TYPES, uploadRecipePhoto } from "../lib/photoUpload";
import { getDefaultServings } from "../lib/preferences";
import { suggestIngredientsForStep } from "../lib/steps";
import { formatTimerInput, parseDuration, parseTimerInput } from "../lib/duration";
import type {
  Ingredient,
  InstructionStep,
  ParsedRecipe,
  Tag,
} from "../lib/types";

const emptyIngredient = (): Ingredient => ({
  name: "",
  quantity: "",
  measurement_type: "",
});

const MAX_TAGS = 5;

/** Which import is waiting for an answer on "replace what is here?". */
type ImportKind = "url" | "text";

/** The ask-before-replacing step shared by the URL and text imports. */
function ConfirmReplace({
  onReplace,
  onKeep,
}: {
  onReplace: () => void;
  onKeep: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-label="Replace the recipe so far?"
      className="mt-2"
    >
      <p className="text-[12px] text-paper">
        Importing replaces the title, ingredients and steps you have now.
        Replace them?
      </p>
      <div className="mt-2 flex gap-2">
        <button onClick={onReplace} className="pill-accent flex-1">
          Replace
        </button>
        <button onClick={onKeep} className="pill-outline flex-1">
          Keep mine
        </button>
      </div>
    </div>
  );
}

/** Textarea that grows with its content instead of scrolling in a fixed box. */
function AutoTextarea({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={2}
      className="w-full resize-none rounded-tile border border-field bg-card px-3 py-2 text-[14px] leading-[1.6] text-textgray placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-accent"
    />
  );
}

export default function RecipeFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const editing = !!id;

  const [title, setTitle] = useState("");
  const [ingredients, setIngredients] = useState<Ingredient[]>([
    emptyIngredient(),
  ]);
  const [instructions, setInstructions] = useState<InstructionStep[]>([
    { step_number: 1, text: "" },
  ]);
  // New recipes start private; editing loads the recipe.
  const [isShareable, setIsShareable] = useState(false);
  const [servings, setServings] = useState<number | "">(() =>
    id ? "" : getDefaultServings(),
  );
  const [totalTime, setTotalTime] = useState<number | "">("");
  const [recipeUrl, setRecipeUrl] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  // Result of the last import: a normal one, or a best guess to be checked.
  const [importNote, setImportNote] = useState<{
    guess: boolean;
    text: string;
  } | null>(null);
  // An import waits here for an answer when the form already has content.
  const [confirmingImport, setConfirmingImport] = useState<ImportKind | null>(
    null,
  );
  // Pasted recipe text, for pages that cannot be fetched.
  const [textOpen, setTextOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  // On the edit form the import card stays closed until it is asked for.
  const [importOpen, setImportOpen] = useState(!id);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [recipeTags, setRecipeTags] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [showTagDropdown, setShowTagDropdown] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const urlRef = useRef<HTMLInputElement>(null);

  // Local previews are object URLs, which leak unless explicitly revoked.
  const blobUrl = useRef<string | null>(null);
  function showPreview(url: string | null, isObjectUrl = false) {
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = isObjectUrl ? url : null;
    setImagePreview(url);
  }
  useEffect(
    () => () => {
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    },
    [],
  );

  async function onPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so picking the same file twice still fires a change event.
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    setUploading(true);
    try {
      const key = await uploadRecipePhoto(file);
      setImageKey(key);
      showPreview(URL.createObjectURL(file), true);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "Upload failed. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  function removePhoto() {
    setImageKey(null);
    showPreview(null);
    setPhotoError(null);
  }

  useEffect(() => {
    api.recipes.tags().then(setAvailableTags).catch(() => setAvailableTags([]));
  }, []);

  // Import is part of the page now, not a modal. ?import=1 focuses it; with
  // &url=... (the empty-cookbook box) it also starts the import. The form is
  // empty on a new recipe, so there is nothing to confirm over.
  const autoImported = useRef(false);
  useEffect(() => {
    // A share from the phone's share sheet arrives as ?title=&text=&url=, and
    // the link is often inside `text`. Those params alone start an import too.
    const shared = sharedUrl(searchParams);
    if (editing) return;
    if (searchParams.get("import") !== "1" && !shared) return;
    const url = shared || searchParams.get("url")?.trim();
    if (!url) {
      urlRef.current?.focus();
      return;
    }
    if (autoImported.current) return;
    autoImported.current = true;
    setRecipeUrl(url);
    runImport(url);
  }, [searchParams, editing]);

  // The browser-import page hands over a draft it already parsed.
  const handedOver = useRef(false);
  useEffect(() => {
    if (editing || handedOver.current) return;
    const state = location.state as {
      importedDraft?: { draft: ParsedRecipe; url: string };
    } | null;
    const handed = state?.importedDraft;
    if (!handed) return;
    handedOver.current = true;
    setRecipeUrl(handed.url);
    applyDraft(handed.draft);
    // Drop the state so a refresh does not fill the form again.
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: null,
    });
  }, [location, editing]);

  // The form is not shown until the recipe has loaded (see below): saving an
  // empty form over a recipe that failed to load would erase it.
  const recipeLoad = useLoad(
    () => (id ? api.recipes.get(id) : Promise.resolve(undefined)),
    [id],
  );

  useEffect(() => {
    const r = recipeLoad.data;
    if (!r) return;
    setTitle(r.title);
    setIngredients(r.ingredients.length ? r.ingredients : [emptyIngredient()]);
    setInstructions(
      seedDurations(
        r.instructions.length ? r.instructions : [{ step_number: 1, text: "" }],
      ),
    );
    setIsShareable(r.is_shareable);
    setServings(r.servings ?? "");
    setTotalTime(r.total_time ?? "");
    setRecipeUrl(r.import_source_url ?? "");
    setRecipeTags(r.recipe_tags ?? []);
    setImageKey(r.image_key ?? null);
    setImagePreview(r.image_url ?? null);
  }, [recipeLoad.data]);

  function updateIngredient(i: number, patch: Partial<Ingredient>) {
    setIngredients((list) =>
      list.map((ing, idx) => (idx === i ? { ...ing, ...patch } : ing)),
    );
  }
  /** Ingredients shown for a step: the curated list, or a live suggestion. */
  function stepIngredients(step: InstructionStep): number[] {
    return step.ingredients ?? suggestIngredientsForStep(ingredients, step.text);
  }

  /**
   * Give every step an explicit duration on load: stored if it has one, else
   * read from its text. Deriving it at render time instead meant clearing the
   * box fell straight back to the parsed value, so a timer couldn't be deleted.
   */
  function seedDurations(steps: InstructionStep[]): InstructionStep[] {
    return steps.map((s) => ({
      ...s,
      duration_seconds: s.duration_seconds ?? parseDuration(s.text) ?? 0,
    }));
  }

  /** Empty box parses to 0 -- "no timer" -- which is not the same as unset. */
  function setStepDuration(i: number, raw: string) {
    const seconds = parseTimerInput(raw);
    if (seconds === null) return;
    setInstructions((list) =>
      list.map((s, idx) => (idx === i ? { ...s, duration_seconds: seconds } : s)),
    );
  }

  /** Editing the chips freezes the suggestion into a real list for that step. */
  function setStepIngredients(i: number, next: number[]) {
    setInstructions((list) =>
      list.map((s, idx) =>
        idx === i ? { ...s, ingredients: [...next].sort((a, b) => a - b) } : s,
      ),
    );
  }

  /** Drop an ingredient and re-point every curated index that sat after it. */
  function removeIngredient(index: number) {
    setIngredients((list) => list.filter((_, idx) => idx !== index));
    setInstructions((list) =>
      list.map((s) =>
        s.ingredients
          ? {
              ...s,
              ingredients: s.ingredients
                .filter((n) => n !== index)
                .map((n) => (n > index ? n - 1 : n)),
            }
          : s,
      ),
    );
  }

  function updateStep(i: number, text: string) {
    setInstructions((list) =>
      list.map((s, idx) => (idx === i ? { ...s, text } : s)),
    );
  }
  function reindex(list: InstructionStep[]): InstructionStep[] {
    return list.map((s, i) => ({ ...s, step_number: i + 1 }));
  }

  function toggleTag(name: string) {
    setRecipeTags((tags) => {
      if (tags.includes(name)) return tags.filter((t) => t !== name);
      return tags.length < MAX_TAGS ? [...tags, name] : tags;
    });
  }

  /** Fill the form from an import and say how far to trust it. */
  function applyDraft(data: ParsedRecipe) {
    setTitle(data.title);
    if (data.servings != null) setServings(data.servings);
    if (data.total_time != null) setTotalTime(data.total_time);
    const ing = data.ingredients?.length
      ? data.ingredients
      : [emptyIngredient()];
    const steps = data.instructions?.length
      ? reindex(data.instructions)
      : [{ step_number: 1, text: "" }];
    setIngredients(ing);
    setInstructions(seedDurations(steps));
    const counts = `${data.ingredients?.length ?? 0} ingredients and ${
      data.instructions?.length ?? 0
    } steps`;
    setImportNote(
      data.source === "heuristic"
        ? {
            guess: true,
            text: "This page has no recipe data, so this is a best guess at the ingredients and steps. Check every line before saving.",
          }
        : data.source === "text"
          ? {
              guess: false,
              text: `Read ${counts} from the text · check every line`,
            }
          : {
              guess: false,
              text: `Imported ${counts} · check the quantities below`,
            },
    );
  }

  function runImport(url: string) {
    setConfirmingImport(null);
    setIsParsing(true);
    setParseError(null);
    setTextError(null);
    setImportNote(null);
    api.recipes
      .parseUrl(url)
      .then(applyDraft)
      .catch((err: unknown) => {
        // Surface the backend's specific reason when available.
        setParseError(
          (err instanceof ApiError && err.message) ||
            "Failed to parse recipe. Try another URL.",
        );
      })
      .finally(() => setIsParsing(false));
  }

  function runTextImport(text: string) {
    setConfirmingImport(null);
    setIsParsing(true);
    setParseError(null);
    setTextError(null);
    setImportNote(null);
    api.recipes
      .parseText(text)
      .then(applyDraft)
      .catch((err: unknown) => {
        setTextError(
          (err instanceof ApiError && err.message) ||
            "Couldn't read a recipe from that text. Try again.",
        );
      })
      .finally(() => setIsParsing(false));
  }

  /** Import replaces the title, ingredients and steps, so ask first if any exist. */
  function startImport() {
    const url = recipeUrl.trim();
    if (!url) return;
    if (formHasContent) setConfirmingImport("url");
    else runImport(url);
  }

  function startTextImport() {
    const text = pasteText.trim();
    if (!text) return;
    if (formHasContent) setConfirmingImport("text");
    else runTextImport(text);
  }

  const cleanTitle = title.trim();
  const filledIngredients = ingredients.filter((i) => i.name.trim());
  const filledSteps = instructions.filter((s) => s.text.trim());
  const formHasContent =
    !!cleanTitle || filledIngredients.length > 0 || filledSteps.length > 0;

  function submit() {
    setFormError(null);
    const cleanIngredients = filledIngredients.map((i) => ({
      ...i,
      name: i.name.trim(),
    }));
    const cleanInstructions = filledSteps.map((s, idx) => ({
      step_number: idx + 1,
      text: s.text.trim(),
      // null stays null, so an uncurated step keeps falling back to matching.
      ingredients: s.ingredients ?? null,
      // 0 is preserved deliberately: it records "no timer here", so the text
      // is never re-parsed and the timer never comes back.
      duration_seconds: s.duration_seconds ?? parseDuration(s.text) ?? 0,
    }));

    if (!cleanTitle) return setFormError("Please add a recipe title.");
    if (!cleanIngredients.length)
      return setFormError("Add at least one ingredient.");
    if (!cleanInstructions.length)
      return setFormError("Add at least one instruction step.");

    const payload = {
      title: cleanTitle,
      ingredients: cleanIngredients,
      instructions: cleanInstructions,
      is_shareable: isShareable,
      servings: servings === "" ? null : Number(servings),
      total_time: totalTime === "" ? null : Number(totalTime),
      recipe_tags: recipeTags,
      image_key: imageKey,
      ...(recipeUrl.trim() ? { import_source_url: recipeUrl.trim() } : {}),
    };

    setSaving(true);
    (editing && id
      ? api.recipes.update(id, payload)
      : api.recipes.create(payload)
    )
      .then((saved) =>
        navigate(editing ? "/recipes" : `/recipes/${saved.recipe_id}`),
      )
      .catch(() => {
        setFormError("Couldn't save the recipe. Please try again.");
        setSaving(false);
      });
  }

  const filteredTags = availableTags.filter((t) =>
    t.name.toLowerCase().includes(tagSearch.toLowerCase()),
  );

  // "Before you save" -- computed from the form, never decorative.
  const checks: { ok: boolean; text: string }[] = [
    { ok: !!cleanTitle, text: cleanTitle ? "Title set" : "Needs a title" },
    {
      ok: filledIngredients.length > 0,
      text: filledIngredients.length
        ? `${filledIngredients.length} ingredients`
        : "Add at least one ingredient",
    },
    {
      ok: filledSteps.length > 0,
      text: filledSteps.length
        ? `${filledSteps.length} steps`
        : "Add at least one step",
    },
    {
      ok: servings !== "",
      text:
        servings !== ""
          ? `Serves ${servings}`
          : "No servings — shopping lists can't scale without it",
    },
    {
      ok: totalTime !== "",
      text: totalTime !== "" ? `${totalTime} min` : "No time set (optional)",
    },
  ];

  if (editing && !recipeLoad.data) {
    return (
      <div className="px-4 pb-10 pt-4 sm:px-[22px]">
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

  // Another user's recipe comes back without an owner. The server would refuse
  // the save, so don't offer the editor.
  if (editing && recipeLoad.data && !recipeLoad.data.owner_id) {
    return (
      <div className="px-4 pb-10 pt-4 sm:px-[22px]">
        <div className="card-surface p-10 text-center">
          <p className="text-[14px] text-textgray">
            This is someone else’s recipe. To change it, open it and choose
            Edit to make your own copy.
          </p>
          <Link to={`/recipes/${id}`} className="pill-outline mt-4 inline-flex">
            Open recipe
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 pb-10 pt-4 sm:px-[22px]">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-[26px] font-semibold text-primary sm:text-[30px]">
          {editing ? "Edit recipe" : "New recipe"}
        </h1>
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(-1)} className="pill-outline">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="pill-primary">
            {saving ? "Saving…" : "Save recipe"}
          </button>
        </div>
      </div>

      {formError && (
        <p className="mt-2 text-[13px] font-semibold text-danger">{formError}</p>
      )}

      <div className="mt-4 flex flex-col gap-4 xl:flex-row">
        <div className="min-w-0 flex-1 space-y-4">
          {/* Title + meta */}
          <section className="card-surface p-4 sm:p-[18px]">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Recipe title"
              aria-label="Recipe title"
              className="w-full border-b border-line-soft bg-transparent pb-2 font-serif text-[26px] font-semibold text-primary placeholder:text-placeholder focus:border-terracotta focus:outline-none sm:text-[30px]"
            />

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
              <label className="flex items-center gap-2 text-[13px] text-muted">
                Serves
                <input
                  type="number"
                  min={1}
                  value={servings}
                  onChange={(e) =>
                    setServings(
                      e.target.value === "" ? "" : Number(e.target.value),
                    )
                  }
                  placeholder="—"
                  className="w-16 rounded border border-field bg-card px-2 py-1 text-[13px] text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </label>
              <label className="flex items-center gap-2 text-[13px] text-muted">
                Takes
                <input
                  type="number"
                  min={1}
                  value={totalTime}
                  onChange={(e) =>
                    setTotalTime(
                      e.target.value === "" ? "" : Number(e.target.value),
                    )
                  }
                  placeholder="—"
                  className="w-16 rounded border border-field bg-card px-2 py-1 text-[13px] text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
                min
              </label>
              <div className="flex items-center gap-2.5">
                <span className="text-[13px] text-muted">Visibility</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isShareable}
                  onClick={() => setIsShareable((v) => !v)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                    isShareable ? "bg-accent" : "bg-check"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      isShareable ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
                <span className="text-[13px] font-semibold text-primary">
                  {isShareable ? "Public" : "Private"}
                </span>
                <span className="meta">
                  {isShareable
                    ? "anyone can see it, without an account"
                    : "only you"}
                </span>
              </div>
            </div>

            {/* Tags */}
            <div className="relative mt-4 flex flex-wrap items-center gap-2">
              {recipeTags.map((tag) => (
                <span key={tag} className="chip-tag gap-1">
                  {tag}
                  <button
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-label={`Remove ${tag}`}
                    className="leading-none text-muted transition hover:text-danger"
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setShowTagDropdown((v) => !v);
                  setTagSearch("");
                }}
                className="rounded-pill border border-dashed border-terracotta-line px-3 py-1 text-[12px] font-semibold text-terracotta transition hover:bg-terracotta-tint"
              >
                + Tag
              </button>
              <span className="meta">
                {recipeTags.length} of {MAX_TAGS}
              </span>

              {showTagDropdown && (
                <div className="card-surface absolute left-0 top-9 z-10 max-h-64 w-64 overflow-y-auto p-2 shadow-sheet">
                  <input
                    value={tagSearch}
                    onChange={(e) => setTagSearch(e.target.value)}
                    placeholder="Search tags…"
                    aria-label="Search tags"
                    className="search-pill"
                  />
                  <div className="mt-2 space-y-0.5">
                    {filteredTags.map((tag) => {
                      const checked = recipeTags.includes(tag.name);
                      return (
                        <label
                          key={tag.id}
                          className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded px-1 text-[13px] text-textgray hover:bg-paper"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && recipeTags.length >= MAX_TAGS}
                            onChange={() => toggleTag(tag.name)}
                            className="h-4 w-4 accent-accent"
                          />
                          {tag.name}
                        </label>
                      );
                    })}
                    {!filteredTags.length && (
                      <p className="meta px-1 py-2">No tags found.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Editors */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card-surface p-4 sm:p-[18px]">
              <h2 className="font-serif text-[20px] font-semibold text-primary">
                Ingredients
              </h2>
              <div className="mt-3 space-y-1.5">
                <div className="flex gap-2 px-0.5">
                  <span className="eyebrow w-[52px]">Qty</span>
                  <span className="eyebrow w-[68px]">Unit</span>
                  <span className="eyebrow flex-1">Ingredient</span>
                  <span className="w-[22px]" />
                </div>
                {ingredients.map((ing, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={ing.quantity}
                      onChange={(e) =>
                        updateIngredient(i, { quantity: e.target.value })
                      }
                      aria-label={`Quantity for ingredient ${i + 1}`}
                      className="h-8 w-[52px] rounded border border-field bg-card px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <input
                      value={ing.measurement_type}
                      onChange={(e) =>
                        updateIngredient(i, { measurement_type: e.target.value })
                      }
                      aria-label={`Unit for ingredient ${i + 1}`}
                      className="h-8 w-[68px] rounded border border-field bg-card px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <input
                      value={ing.name}
                      onChange={(e) =>
                        updateIngredient(i, { name: e.target.value })
                      }
                      aria-label={`Ingredient ${i + 1} name`}
                      className="h-8 min-w-0 flex-1 rounded border border-field bg-card px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <button
                      type="button"
                      onClick={() => removeIngredient(i)}
                      aria-label={`Remove ingredient ${i + 1}`}
                      className="w-[22px] flex-shrink-0 text-muted-2 transition hover:text-danger"
                    >
                      −
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setIngredients((l) => [...l, emptyIngredient()])
                  }
                  className="min-h-[44px] w-full rounded-tile border border-dashed border-terracotta-line text-[12px] font-semibold text-terracotta transition hover:bg-terracotta-tint sm:min-h-[36px]"
                >
                  + Add ingredient
                </button>
                <p className="meta pt-1">
                  Importing from a URL fills this in for you.
                </p>
              </div>
            </section>

            <section className="card-surface p-4 sm:p-[18px]">
              <h2 className="font-serif text-[20px] font-semibold text-primary">
                Method
              </h2>
              <div className="mt-3 space-y-2">
                {instructions.map((step, i) => (
                  <div key={i} className="flex items-start gap-2.5">
                    <span className="step-bubble mt-1">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <AutoTextarea
                        value={step.text}
                        onChange={(v) => updateStep(i, v)}
                        placeholder="What happens in this step?"
                      />

                      {/* Which ingredients this step uses. Suggested from the
                          text until touched, then it's the cook's list. This is
                          what cook mode shows. */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className="eyebrow mr-0.5">Uses</span>
                        {stepIngredients(step).map((n) =>
                          ingredients[n]?.name.trim() ? (
                            <span key={n} className="chip-tag gap-1 py-0.5">
                              {ingredients[n].name}
                              <button
                                type="button"
                                onClick={() =>
                                  setStepIngredients(
                                    i,
                                    stepIngredients(step).filter((x) => x !== n),
                                  )
                                }
                                aria-label={`Remove ${ingredients[n].name} from step ${i + 1}`}
                                className="leading-none text-muted transition hover:text-danger"
                              >
                                ×
                              </button>
                            </span>
                          ) : null,
                        )}

                        {/* Only offers what isn't already on the step. */}
                        {ingredients.some(
                          (ing, n) =>
                            ing.name.trim() && !stepIngredients(step).includes(n),
                        ) && (
                          <select
                            value=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              setStepIngredients(i, [
                                ...stepIngredients(step),
                                Number(e.target.value),
                              ]);
                            }}
                            aria-label={`Add an ingredient to step ${i + 1}`}
                            className="rounded-pill border border-dashed border-terracotta-line bg-transparent px-2 py-0.5 text-[12px] font-semibold text-terracotta"
                          >
                            <option value="">+ ingredient</option>
                            {ingredients.map((ing, n) =>
                              ing.name.trim() &&
                              !stepIngredients(step).includes(n) ? (
                                <option key={n} value={n}>
                                  {ing.name}
                                </option>
                              ) : null,
                            )}
                          </select>
                        )}

                        <label className="ml-1 flex items-center gap-1 text-[12px] text-muted">
                          <span className="eyebrow">Timer</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatTimerInput(step.duration_seconds)}
                            onChange={(e) => setStepDuration(i, e.target.value)}
                            placeholder="—"
                            title="Minutes, or mm:ss for shorter steps"
                            aria-label={`Timer for step ${i + 1}: minutes, or mm:ss`}
                            className="w-16 rounded border border-field bg-card px-1.5 py-0.5 text-[12px] text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                          <span className="text-muted-2">min or m:ss</span>
                        </label>

                        {step.ingredients != null && (
                          <button
                            type="button"
                            onClick={() =>
                              setInstructions((l) =>
                                l.map((s, idx) =>
                                  idx === i ? { ...s, ingredients: null } : s,
                                ),
                              )
                            }
                            aria-label={`Reset step ${i + 1} to suggested ingredients`}
                            title="Go back to matching the step text"
                            className="text-[11px] text-muted-2 underline hover:text-terracotta"
                          >
                            reset
                          </button>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setInstructions((l) =>
                          reindex(l.filter((_, idx) => idx !== i)),
                        )
                      }
                      aria-label={`Remove step ${i + 1}`}
                      className="mt-2 w-[22px] flex-shrink-0 text-muted-2 transition hover:text-danger"
                    >
                      −
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setInstructions((l) =>
                      reindex([...l, { step_number: l.length + 1, text: "" }]),
                    )
                  }
                  className="min-h-[44px] w-full rounded-tile border border-dashed border-terracotta-line text-[12px] font-semibold text-terracotta transition hover:bg-terracotta-tint sm:min-h-[36px]"
                >
                  + Add step
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Rail */}
        {/* Below xl the rail dissolves into the page so that only the import
            card moves above the editor; the other cards stay below it. */}
        <aside className="contents xl:block xl:w-[300px] xl:flex-shrink-0 xl:space-y-3">
          {importOpen ? (
            <div className="panel-dark order-first p-4 xl:order-none">
              <h2 className="font-serif text-[19px] font-semibold">
                Import from a URL
              </h2>
              <p className="mt-0.5 text-[12px] text-accent">
                Paste a recipe page and we’ll pull out the parts.
              </p>
              <input
                ref={urlRef}
                value={recipeUrl}
                onChange={(e) => {
                  setRecipeUrl(e.target.value);
                  setConfirmingImport(null);
                }}
                placeholder="https://…"
                aria-label="Recipe URL"
                className="mt-3 h-9 w-full rounded-pill border border-accent/35 bg-paper/[0.08] px-3.5 text-[13px] text-paper placeholder:text-paper/50 focus:outline-none focus:ring-2 focus:ring-accent"
              />
              {confirmingImport === "url" ? (
                <ConfirmReplace
                  onReplace={() => runImport(recipeUrl.trim())}
                  onKeep={() => setConfirmingImport(null)}
                />
              ) : (
                <button
                  onClick={startImport}
                  disabled={isParsing || !recipeUrl.trim()}
                  className="pill-accent mt-2 w-full"
                >
                  {isParsing ? "Importing…" : "Import"}
                </button>
              )}
              {importNote &&
                (importNote.guess ? (
                  <p
                    role="status"
                    className="mt-2 rounded-tile bg-terracotta-tint px-3 py-2 text-[12px] text-primary"
                  >
                    <span className="font-bold">! </span>
                    {importNote.text}
                  </p>
                ) : (
                  <p role="status" className="mt-2 text-[12px] text-accent">
                    ✓ {importNote.text}
                  </p>
                ))}
              {parseError && (
                <div className="mt-2 space-y-3">
                  <p role="alert" className="text-[12px] text-white">
                    ! {parseError}
                  </p>
                  <p className="text-[12px] text-paper">
                    Some sites block imports. You can still get the recipe in:
                  </p>
                  <BookmarkletLink dark />
                  <p className="text-[12px] text-paper">
                    Or copy the recipe from the page and paste it as text.
                  </p>
                </div>
              )}

              <div className="mt-3 border-t border-accent/35 pt-3">
                {textOpen ? (
                  <>
                    <label
                      htmlFor="recipe-text"
                      className="text-[12px] font-semibold text-paper"
                    >
                      Paste the recipe text
                    </label>
                    <textarea
                      id="recipe-text"
                      value={pasteText}
                      onChange={(e) => {
                        setPasteText(e.target.value);
                        setConfirmingImport(null);
                      }}
                      rows={6}
                      placeholder={"Ingredients\n2 cups flour\n\nMethod\n1. Mix…"}
                      className="mt-1.5 w-full resize-y rounded-tile border border-accent/35 bg-paper/[0.08] px-3 py-2 text-[13px] text-paper placeholder:text-paper/50 focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    {confirmingImport === "text" ? (
                      <ConfirmReplace
                        onReplace={() => runTextImport(pasteText.trim())}
                        onKeep={() => setConfirmingImport(null)}
                      />
                    ) : (
                      <button
                        onClick={startTextImport}
                        disabled={isParsing || !pasteText.trim()}
                        className="pill-accent mt-2 w-full"
                      >
                        {isParsing ? "Reading…" : "Fill in from text"}
                      </button>
                    )}
                    {textError && (
                      <p role="alert" className="mt-2 text-[12px] text-white">
                        ! {textError}
                      </p>
                    )}
                  </>
                ) : (
                  <button
                    onClick={() => setTextOpen(true)}
                    className="text-[12px] font-semibold text-accent hover:underline"
                  >
                    Paste the recipe text
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="card-surface order-first p-4 xl:order-none">
              <p className="meta">
                Importing again replaces the title, ingredients and steps.
              </p>
              <button
                onClick={() => setImportOpen(true)}
                className="pill-outline mt-2 w-full"
              >
                Replace from a URL
              </button>
            </div>
          )}

          <div className="card-surface p-4">
            <h2 className="font-serif text-[19px] font-semibold text-primary">
              Photo
            </h2>
            <div className="mt-2.5 flex items-start gap-3">
              <img
                src={imagePreview || imageForTags(recipeTags, id)}
                alt=""
                className={`h-[120px] w-[120px] flex-shrink-0 rounded-tile border border-line bg-cardalt object-cover ${
                  uploading ? "opacity-50" : ""
                }`}
              />
              <div className="flex min-w-0 flex-col items-start gap-1.5">
                <label
                  className={`pill-primary cursor-pointer ${
                    uploading ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  {uploading
                    ? "Uploading…"
                    : imageKey
                      ? "Replace"
                      : "Upload photo"}
                  <input
                    type="file"
                    accept={ACCEPTED_TYPES.join(",")}
                    onChange={onPhotoChange}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
                {imageKey && !uploading && (
                  <button
                    type="button"
                    onClick={removePhoto}
                    className="text-[12px] text-muted-2 underline hover:text-danger"
                  >
                    Remove photo
                  </button>
                )}
                <p className="meta">
                  {imageKey
                    ? "Your photo."
                    : "Picked from your tags — upload to replace."}
                </p>
              </div>
            </div>
            {photoError && (
              <p className="mt-2 text-[12px] text-danger">{photoError}</p>
            )}
          </div>

          <div className="card-surface p-4">
            <h2 className="font-serif text-[19px] font-semibold text-primary">
              Before you save
            </h2>
            <ul className="mt-2.5 space-y-1.5">
              {checks.map((c) => (
                <li
                  key={c.text}
                  className={`flex gap-2 text-[13px] ${
                    c.ok ? "text-sage" : "text-terracotta"
                  }`}
                >
                  <span className="font-bold">{c.ok ? "✓" : "!"}</span>
                  <span>{c.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
