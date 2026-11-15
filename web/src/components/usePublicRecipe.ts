import { useEffect } from "react";
import { api } from "../lib/api";
import type { PublicRecipe } from "../lib/types";
import { useLoad } from "../lib/useLoad";
import { sampleRecipe } from "../sample/recipe";

/**
 * Loads a public recipe (or the bundled sample, with no request) for the
 * public pages, and titles the browser tab after it while it is shown.
 */
export function usePublicRecipe(id: string, sample: boolean) {
  const load = useLoad<PublicRecipe>(
    () =>
      sample ? Promise.resolve(sampleRecipe) : api.publicRecipes.get(id),
    [id, sample],
  );
  const title = load.data?.title;

  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = `${title} · ForkStack`;
    return () => {
      document.title = before;
    };
  }, [title]);

  return load;
}
