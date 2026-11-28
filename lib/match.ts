import type { Recipe, RecipeBook } from "./recipes";
import { normalize } from "./normalize";

export type MatchQuery = {
  /** Ingredients the user has, ideally using the recipe vocabulary names. */
  have: string[];
  /** Ingredients the user does not want (allergies, dislikes). */
  avoid?: string[];
  /** Recipe ids not to suggest again (already suggested and declined). */
  exclude?: string[];
  maxMinutes?: number | null;
};

export type Match = {
  recipe: Recipe;
  /** 0..1, share of required ingredients the user has. */
  coverage: number;
  score: number;
  haveRequired: string[];
  missingRequired: string[];
  haveOptional: string[];
};

/** Does the user's ingredient `h` cover the recipe ingredient `r`? Both normalized. */
export function covers(h: string, r: string): boolean {
  if (h === r) return true;
  // Only singular/plural variants count. Partial words are deliberately NOT matched
  // ("milk" is not "coconut milk", "pepper" is not "bell pepper"); mapping
  // "cherry tomatoes" onto "Tomatoes" is the language model's job.
  return stem(h) === stem(r);
}

/** Very small English plural/singular stemmer: "onions" -> "onion", "tomatoes" -> "tomato". */
function stem(word: string): string {
  return word
    .split(" ")
    .map((w) => {
      if (w.length < 4) return w;
      if (w.endsWith("ies")) return w.slice(0, -3) + "y";
      if (w.endsWith("oes")) return w.slice(0, -2);
      if (w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
      return w;
    })
    .join(" ");
}

/**
 * Score every recipe against what the user has.
 * Required = not optional and not a kitchen basic (salt, oil, ...).
 * Score favours recipes you can cook right now, then fewer missing items,
 * then using more of what you have.
 */
export function rankRecipes(book: RecipeBook, q: MatchQuery): Match[] {
  const have = q.have.map(normalize).filter(Boolean);
  const avoid = (q.avoid ?? []).map(normalize).filter(Boolean);
  const exclude = new Set(q.exclude ?? []);
  const hasIt = (key: string) =>
    book.basics.has(key) || have.some((h) => covers(h, key));

  const results: Match[] = [];
  for (const recipe of book.recipes) {
    if (exclude.has(recipe.id)) continue;
    if (q.maxMinutes && recipe.minutes && recipe.minutes > q.maxMinutes) continue;
    if (recipe.ingredients.some((i) => avoid.some((a) => covers(a, i.key)))) continue;

    const required = recipe.ingredients.filter((i) => !i.optional && !book.basics.has(i.key));
    const optional = recipe.ingredients.filter((i) => i.optional);
    const haveRequired = required.filter((i) => hasIt(i.key)).map((i) => i.name);
    const missingRequired = required.filter((i) => !hasIt(i.key)).map((i) => i.name);
    const haveOptional = optional.filter((i) => hasIt(i.key)).map((i) => i.name);

    // A recipe only counts if the user has at least one of its required ingredients.
    if (required.length > 0 && haveRequired.length === 0) continue;

    const coverage = required.length ? haveRequired.length / required.length : 1;
    const score =
      coverage * 100 -
      missingRequired.length * 5 +
      haveRequired.length * 2 +
      haveOptional.length * 1;

    results.push({ recipe, coverage, score, haveRequired, missingRequired, haveOptional });
  }

  return results.sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title));
}
