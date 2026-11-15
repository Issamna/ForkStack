import { useRef, useState } from "react";
import {
  ImportFileError,
  importRecipes,
  readExport,
} from "../lib/recipeImport";

const SHOWN_FAILURES = 5;

/** Account page: add recipes from a file made by "Export recipes". */
export default function RecipeImportSection({
  onImported,
}: {
  onImported?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Clear the input so choosing the same file again still fires onChange.
    e.target.value = "";
    if (!file) return;

    setResult(null);
    setError(null);
    setBusy(true);
    try {
      const recipes = await readExport(file);
      const failed = await importRecipes(recipes, (done, total) =>
        setProgress(`Importing ${Math.min(done + 1, total)} of ${total}`),
      );
      const made = recipes.length - failed.length;
      if (!failed.length) {
        setResult(`Imported ${made} ${made === 1 ? "recipe" : "recipes"}`);
      } else {
        const shown = failed.slice(0, SHOWN_FAILURES).join(", ");
        const more =
          failed.length > SHOWN_FAILURES
            ? ` and ${failed.length - SHOWN_FAILURES} more`
            : "";
        setResult(
          `Imported ${made} of ${recipes.length}; ${failed.length} failed: ${shown}${more}`,
        );
      }
      if (made) onImported?.();
    } catch (err) {
      setError(
        err instanceof ImportFileError
          ? err.message
          : "We couldn't import that file. Check your connection and try again.",
      );
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  return (
    <section className="card-surface p-4 sm:p-[18px]">
      <h2 className="font-serif text-[21px] font-semibold text-primary">
        Import recipes from a ForkStack export
      </h2>
      <p className="meta mt-1">
        Choose a .json file made by Export recipes. Imported recipes start
        Private. Photos are not imported.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        aria-label="ForkStack export file"
        onChange={onFile}
        className="sr-only"
        tabIndex={-1}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="pill-outline mt-3"
      >
        {busy ? "Importing…" : "Choose file"}
      </button>
      <div role="status" className="mt-2 text-[13px] font-semibold text-primary">
        {progress ?? result}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
