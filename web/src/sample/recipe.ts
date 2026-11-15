import type { PublicRecipe } from "../lib/types";

/**
 * The recipe shown at /sample, linked from the landing page.
 *
 * Source: "Parker House Rolls" from Fannie Merritt Farmer, The Boston
 * Cooking-School Cook Book (1910 revised edition), Project Gutenberg ebook
 * 65061, https://www.gutenberg.org/ebooks/65061. The book is in the public
 * domain. The wording is as printed; only the layout (ingredient list, five
 * steps) is ours. The book gives no servings or total time, so neither is set.
 */
export const sampleRecipe: PublicRecipe = {
  recipe_id: "sample",
  title: "Parker House Rolls",
  servings: null,
  total_time: null,
  recipe_tags: ["bread", "baking"],
  image_url: null,
  import_source_url: "https://www.gutenberg.org/ebooks/65061",
  ingredients: [
    { name: "scalded milk", quantity: "2", measurement_type: "cups" },
    { name: "butter", quantity: "3", measurement_type: "tablespoons" },
    { name: "sugar", quantity: "2", measurement_type: "tablespoons" },
    { name: "salt", quantity: "1", measurement_type: "teaspoon" },
    {
      name: "yeast cake, dissolved in ¼ cup lukewarm water",
      quantity: "1",
      measurement_type: "",
    },
    // The book lists only "Flour". The method uses three cups, then about two
    // and one-half more, so about 5 1/2 cups in all.
    { name: "flour", quantity: "about 5 1/2", measurement_type: "cups" },
  ],
  instructions: [
    {
      step_number: 1,
      text: "Add butter, sugar, and salt to milk; when lukewarm, add dissolved yeast cake and three cups of flour.",
      ingredients: [0, 1, 2, 3, 4, 5],
      duration_seconds: 0,
    },
    {
      step_number: 2,
      text: "Beat thoroughly, cover, and let rise until light; cut down, and add enough flour to knead (it will take about two and one-half cups).",
      ingredients: [5],
      duration_seconds: 0,
    },
    {
      step_number: 3,
      text: "Let rise again, toss on slightly floured board, knead, pat, and roll out to one-third inch thickness.",
      ingredients: [],
      duration_seconds: 0,
    },
    {
      step_number: 4,
      text: "Shape with biscuit-cutter, first dipped in flour. Dip the handle of a case knife in flour, and with it make a crease through the middle of each piece; brush over one-half of each piece with melted butter, fold, and press edges together.",
      ingredients: [1],
      duration_seconds: 0,
    },
    {
      step_number: 5,
      text: "Place in greased pan, one inch apart, cover, let rise, and bake in hot oven twelve to fifteen minutes. As rolls rise they will part slightly, and if hastened in rising are apt to lose their shape.",
      ingredients: [],
      duration_seconds: 720,
    },
  ],
};
