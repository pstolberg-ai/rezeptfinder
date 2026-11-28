import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { normalize } from "./normalize";

export type RecipeIngredient = {
  name: string; // as written in the spreadsheet, e.g. "Tomaten (Dose)"
  key: string; // normalized, used for matching
  amount: string;
  optional: boolean;
};

export type Recipe = {
  id: string;
  title: string;
  /** Optional emoji shown on the recipe card. */
  emoji: string;
  description: string;
  servings: number | null;
  minutes: number | null;
  tags: string[];
  instructions: string;
  ingredients: RecipeIngredient[];
};

export type RecipeBook = {
  recipes: Recipe[];
  /** Ingredients assumed to be in every kitchen (salt, oil, ...). Normalized keys. */
  basics: Set<string>;
  /** Every distinct ingredient name used in the recipes, for the LLM to map onto. */
  vocabulary: string[];
};

const YES = new Set(["ja", "yes", "y", "x", "1", "true", "optional"]);

function readCsv(file: string): Record<string, string>[] {
  // Strip a BOM; Excel adds one when saving "CSV UTF-8".
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
    transform: (v) => v.trim(),
  });
  // The delimiter is auto-detected, so both "," and German Excel's ";" work.
  const errors = parsed.errors.filter((e) => e.code !== "UndetectableDelimiter");
  if (errors.length) {
    const e = errors[0];
    throw new Error(`${path.basename(file)} row ${(e.row ?? 0) + 2}: ${e.message}`);
  }
  return parsed.data;
}

function toNumber(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Load and validate the recipe spreadsheets. Throws a readable error if something is off. */
export function loadRecipeBook(dataDir = path.join(process.cwd(), "data")): RecipeBook {
  const recipeRows = readCsv(path.join(dataDir, "recipes.csv"));
  const ingredientRows = readCsv(path.join(dataDir, "recipe_ingredients.csv"));
  const basicsFile = path.join(dataDir, "basics.csv");
  const basicRows = fs.existsSync(basicsFile) ? readCsv(basicsFile) : [];

  const recipes = new Map<string, Recipe>();
  for (const [i, row] of recipeRows.entries()) {
    const id = row.id;
    if (!id) throw new Error(`recipes.csv row ${i + 2}: missing id`);
    if (!row.title) throw new Error(`recipes.csv row ${i + 2}: missing title`);
    if (recipes.has(id)) throw new Error(`recipes.csv: duplicate id "${id}"`);
    recipes.set(id, {
      id,
      title: row.title,
      emoji: row.emoji ?? "",
      description: row.description ?? "",
      servings: toNumber(row.servings),
      minutes: toNumber(row.minutes),
      tags: (row.tags ?? "").split(";").map((t) => t.trim()).filter(Boolean),
      instructions: row.instructions ?? "",
      ingredients: [],
    });
  }

  for (const [i, row] of ingredientRows.entries()) {
    const recipe = recipes.get(row.recipe_id);
    if (!recipe) {
      throw new Error(
        `recipe_ingredients.csv row ${i + 2}: recipe_id "${row.recipe_id}" is not in recipes.csv`,
      );
    }
    if (!row.ingredient) throw new Error(`recipe_ingredients.csv row ${i + 2}: missing ingredient`);
    recipe.ingredients.push({
      name: row.ingredient,
      key: normalize(row.ingredient),
      amount: row.amount ?? "",
      optional: YES.has((row.optional ?? "").toLowerCase()),
    });
  }

  for (const r of recipes.values()) {
    if (r.ingredients.length === 0) throw new Error(`Recipe "${r.id}" has no ingredients`);
  }

  const vocabulary = [
    ...new Set([...recipes.values()].flatMap((r) => r.ingredients.map((i) => i.name))),
  ].sort((a, b) => a.localeCompare(b, "de"));

  return {
    recipes: [...recipes.values()],
    basics: new Set(basicRows.map((r) => normalize(r.ingredient)).filter(Boolean)),
    vocabulary,
  };
}

let cached: RecipeBook | null = null;
export function getRecipeBook(): RecipeBook {
  if (!cached || process.env.NODE_ENV === "development") cached = loadRecipeBook();
  return cached;
}
