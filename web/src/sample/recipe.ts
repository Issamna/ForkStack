import type { PublicRecipe } from "../lib/types";

/**
 * The recipe shown at /sample, linked from the landing page.
 *
 * PLACEHOLDER: a plain recipe written for this page, not taken from any site.
 * The owner means to replace it with one of their own.
 */
export const sampleRecipe: PublicRecipe = {
  recipe_id: "sample",
  title: "Red Lentil and Tomato Soup",
  servings: 4,
  total_time: 40,
  recipe_tags: ["soup", "vegetarian", "dinner"],
  image_url: null,
  ingredients: [
    { name: "olive oil", quantity: "2", measurement_type: "tbsp" },
    { name: "onion, chopped", quantity: "1", measurement_type: "" },
    { name: "carrots, chopped", quantity: "2", measurement_type: "" },
    { name: "garlic", quantity: "3", measurement_type: "cloves" },
    { name: "ground cumin", quantity: "1", measurement_type: "tsp" },
    { name: "red lentils, rinsed", quantity: "1", measurement_type: "cup" },
    { name: "chopped tomatoes", quantity: "1", measurement_type: "can" },
    { name: "vegetable stock", quantity: "4", measurement_type: "cups" },
    { name: "lemon juice", quantity: "1", measurement_type: "tbsp" },
    { name: "salt", quantity: "1/2", measurement_type: "tsp" },
  ],
  instructions: [
    {
      step_number: 1,
      text: "Warm the oil in a large pot over medium heat. Add the onion and carrots and cook until soft, about 8 minutes.",
      ingredients: [0, 1, 2],
      duration_seconds: 480,
    },
    {
      step_number: 2,
      text: "Add the garlic and cumin and cook for 1 minute.",
      ingredients: [3, 4],
      duration_seconds: 60,
    },
    {
      step_number: 3,
      text: "Add the lentils, tomatoes and stock. Bring to a boil, then lower the heat and simmer until the lentils are soft, about 20 minutes.",
      ingredients: [5, 6, 7],
      duration_seconds: 1200,
    },
    {
      step_number: 4,
      text: "Blend until smooth, or leave it chunky. Stir in the lemon juice and salt, then taste and add more salt if needed.",
      ingredients: [8, 9],
      duration_seconds: 0,
    },
  ],
};
