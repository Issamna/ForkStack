/**
 * Client-side quantity scaling for the preview/detail scale controls.
 *
 * Quantities are free-text ("350", "1 1/2", "0.25", "a pinch"). Anything that
 * doesn't parse as a number is returned untouched rather than guessed at --
 * scaling "a pinch" by 2 is worse than leaving it alone.
 */

import type { Ingredient } from "./types";

const UNICODE_FRACTIONS: Record<string, number> = {
  "¼": 0.25,
  "½": 0.5,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅕": 0.2,
  "⅖": 0.4,
  "⅗": 0.6,
  "⅘": 0.8,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
};

const FRACTIONS: [string, number][] = [
  ["1/4", 0.25],
  ["1/3", 1 / 3],
  ["1/2", 0.5],
  ["2/3", 2 / 3],
  ["3/4", 0.75],
];

/** One number from text with no range in it: "2", "1/2", "1 1/2", "1½". */
function parseOne(raw: string): number | null {
  let s = raw;
  let total = 0;
  let found = false;
  for (const [sym, val] of Object.entries(UNICODE_FRACTIONS)) {
    const count = s.split(sym).length - 1;
    if (count) {
      total += val * count;
      found = true;
      s = s.split(sym).join(" ");
    }
  }
  for (const tok of s.split(/\s+/)) {
    const frac = tok.match(/^(\d+)\/(\d+)$/);
    if (frac && Number(frac[2])) {
      total += Number(frac[1]) / Number(frac[2]);
      found = true;
    } else if (/^\d+(?:\.\d+)?$/.test(tok)) {
      total += Number(tok);
      found = true;
    }
  }
  return found ? total : null;
}

/**
 * [low, high] for a quantity text; high is null unless it is a range.
 * "1-2" -> [1, 2], "1 1/2" -> [1.5, null], "to taste" -> [null, null].
 * Same rules as parse_amount in src/utils/quantity.py (shared/quantity-cases.json).
 */
export function parseAmount(raw: string): [number | null, number | null] {
  const text = raw.trim().toLowerCase();
  if (!text) return [null, null];
  const parts = text.split(/\s*(?:-|–|—|\bto\b)\s*/);
  if (parts.length === 1) return [parseOne(text), null];
  const vals = parts.map(parseOne).filter((v): v is number => v !== null);
  if (vals.length >= 2) return [Math.min(...vals), Math.max(...vals)];
  return vals.length ? [vals[0], null] : [null, null];
}

/** Below this, a fraction reads naturally ("1 1/4 tbsp"); above it, absurd. */
const FRACTION_CEILING = 10;

/** Display text for an amount; halves round up, as in the backend. */
export function formatQuantity(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));

  // Large amounts are weights and volumes -- "437 1/2 g" is nobody's idea of a
  // measurement. Round those to whole units and keep fractions for the small
  // spoon-and-cup quantities they actually suit.
  if (n >= FRACTION_CEILING) return String(Math.floor(n + 0.5));

  const whole = Math.floor(n);
  const rest = n - whole;
  for (const [label, value] of FRACTIONS) {
    if (Math.abs(rest - value) < 0.02) {
      return whole ? `${whole} ${label}` : label;
    }
  }
  return String(Math.floor(n * 100 + 0.5) / 100);
}

const UNICODE_CLASS = Object.keys(UNICODE_FRACTIONS).join("");
const NUMBER = `(?:\\d+\\/\\d+|\\d+\\s+\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s*[${UNICODE_CLASS}]|[${UNICODE_CLASS}]|\\d+(?:\\.\\d+)?)`;
/** The whole text is a number or a range of two: no unit, note or other words. */
const WHOLE_QUANTITY = new RegExp(`^${NUMBER}(?:\\s*(?:-|–|—|to)\\s*${NUMBER})?$`, "i");

/**
 * Scales a quantity text; a range scales at both ends. Text that is not purely
 * a quantity ("a pinch", "2 large", "1 (14 oz)") is returned as is.
 */
export function scaleQuantity(quantity: string, factor: number): string {
  if (factor === 1) return quantity;
  if (!WHOLE_QUANTITY.test(quantity.trim())) return quantity;
  const [low, high] = parseAmount(quantity);
  if (low === null) return quantity;
  const scaled = formatQuantity(low * factor);
  return high === null ? scaled : `${scaled}-${formatQuantity(high * factor)}`;
}

/**
 * An ingredient's quantity for display at a scale. Prefers the numbers the
 * server stored (`amount`, `amount_max`); falls back to the typed text when
 * there are none. At factor 1 the typed text is shown as written.
 */
export function scaledIngredientQuantity(
  ingredient: Pick<Ingredient, "quantity" | "amount" | "amount_max">,
  factor: number,
): string {
  const { quantity, amount, amount_max } = ingredient;
  if (factor === 1 || amount == null) return scaleQuantity(quantity, factor);
  const low = formatQuantity(amount * factor);
  return amount_max == null ? low : `${low}-${formatQuantity(amount_max * factor)}`;
}

/**
 * How far to scale a recipe's quantities for a serving count. Without both
 * numbers there is nothing to scale against, so quantities stay as written.
 */
export function servingsFactor(
  base: number | null | undefined,
  servings: number | null | undefined,
): number {
  return base && servings ? servings / base : 1;
}

/** A servings count from a query string: a whole number of 1 or more, else null. */
export function parseServings(raw: string | null): number | null {
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 ? n : null;
}

/** Loose canonical form for comparing an ingredient to a shopping-list line. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .trim()
    .replace(/s$/, "");
}
