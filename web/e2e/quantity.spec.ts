import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { formatQuantity, parseAmount, scaledIngredientQuantity, scaleQuantity } from "../src/lib/quantity";

// The same cases the backend checks in src/tests/unit/test_quantity_rules.py.
const cases = JSON.parse(
  readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), "../../shared/quantity-cases.json"),
    "utf8",
  ),
) as {
  parse: [string, [number | null, number | null]][];
  format: [number, string][];
};

test.describe("shared quantity rules", () => {
  for (const [text, expected] of cases.parse) {
    test(`parse ${JSON.stringify(text)}`, () => {
      expect(parseAmount(text)).toEqual(expected);
    });
  }

  for (const [value, expected] of cases.format) {
    test(`format ${value}`, () => {
      expect(formatQuantity(value)).toBe(expected);
    });
  }
});

test.describe("scaleQuantity", () => {
  const scaled: [string, number, string][] = [
    ["1 1/2", 2, "3"],
    ["1-2", 2, "2-4"],
    ["1 to 2", 3, "3-6"],
    ["½", 3, "1 1/2"],
    ["350", 1.5, "525"],
    ["a pinch", 2, "a pinch"],
    ["to taste", 2, "to taste"],
    ["2 large", 2, "2 large"],
    ["1 (14 oz)", 2, "1 (14 oz)"],
    ["½", 2, "1"],
    ["1 to 2", 2, "2-4"],
  ];
  for (const [quantity, factor, expected] of scaled) {
    test(`${quantity} x ${factor}`, () => {
      expect(scaleQuantity(quantity, factor)).toBe(expected);
    });
  }
});

test.describe("scaledIngredientQuantity", () => {
  const ing = (quantity: string, amount: number | null, amount_max: number | null = null) => ({
    quantity,
    amount,
    amount_max,
  });
  const scaled: [ReturnType<typeof ing>, number, string][] = [
    [ing("1 1/2", 1.5), 1, "1 1/2"],
    [ing("1 1/2", 1.5), 2, "3"],
    [ing("1-2", 1, 2), 2, "2-4"],
    [ing("1-2", 1, 2), 1, "1-2"],
    [ing("1 to 2", 1, 2), 1, "1 to 2"],
    [ing("½", 0.5), 3, "1 1/2"],
    [ing("2 large", 2), 2, "4"],
    [ing("1-2", null), 2, "2-4"],
    [ing("a pinch", null), 2, "a pinch"],
  ];
  for (const [ingredient, factor, expected] of scaled) {
    test(`${ingredient.quantity} (${ingredient.amount}) x ${factor}`, () => {
      expect(scaledIngredientQuantity(ingredient, factor)).toBe(expected);
    });
  }

  test("an ingredient with no stored amounts falls back to the typed text", () => {
    expect(scaledIngredientQuantity({ quantity: "1-2" }, 2)).toBe("2-4");
  });
});
