import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import LoadError from "../components/LoadError";
import PublicHeader from "../components/PublicHeader";
import { api } from "../lib/api";
import { recipeImage } from "../lib/imageHelper";
import type { PublicRecipeSummary } from "../lib/types";
import { useLoad } from "../lib/useLoad";

/** "35 min · serves 4 · soup, dinner" — every part is optional. */
function metaLine(r: PublicRecipeSummary): string {
  return [
    r.total_time ? `${r.total_time} min` : null,
    r.servings ? `serves ${r.servings}` : null,
    r.recipe_tags?.length ? r.recipe_tags.slice(0, 3).join(", ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Every public recipe, open to anyone at /discover. */
export default function DiscoverPage() {
  const load = useLoad(() => api.publicRecipes.list(), []);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const before = document.title;
    document.title = "Public recipes · ForkStack";
    return () => {
      document.title = before;
    };
  }, []);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const all = load.data ?? [];
    const matched = q
      ? all.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            (r.recipe_tags ?? []).some((t) => t.toLowerCase().includes(q)),
        )
      : all;
    return [...matched].sort((a, b) => a.title.localeCompare(b.title));
  }, [load.data, filter]);

  return (
    <div className="min-h-screen bg-paper">
      <PublicHeader />
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-[22px]">
        <h1 className="font-serif text-[32px] font-semibold leading-[1.1] text-primary">
          Public recipes
        </h1>
        <p className="meta mt-2">
          Recipes their owners made public. Anyone can open them, without an
          account.
        </p>

        <div className="mt-4">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by name or tag"
            aria-label="Filter public recipes"
            className="search-pill"
          />
        </div>

        <section className="card-surface mt-4 p-2">
          {load.loading && (
            <p className="meta px-4 py-10 text-center">Loading recipes…</p>
          )}

          {load.error && (
            <div className="px-4 py-10">
              <LoadError
                message="We couldn’t load the public recipes. Check your connection and try again."
                error={load.error}
                onRetry={load.retry}
              />
            </div>
          )}

          {!load.loading && !load.error && visible.length === 0 && (
            <p className="meta px-4 py-10 text-center">
              {filter
                ? `Nothing matches “${filter}”.`
                : "No recipes are public yet."}
            </p>
          )}

          {visible.map((r) => (
            <Link key={r.recipe_id} to={`/r/${r.recipe_id}`} className="index-row">
              <img src={recipeImage(r)} alt="" className="index-thumb" />
              <span className="min-w-0 flex-1">
                <span className="index-title block">{r.title}</span>
                <span className="meta block truncate">{metaLine(r)}</span>
              </span>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
