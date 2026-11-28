import { describe, expect, it } from "vitest";
import { loadRecipeBook } from "@/lib/recipes";
import { rankRecipes, covers } from "@/lib/match";

const book = loadRecipeBook();

describe("recipe data", () => {
  it("loads and validates the spreadsheets", () => {
    expect(book.recipes.length).toBeGreaterThan(0);
    for (const r of book.recipes) expect(r.ingredients.length).toBeGreaterThan(0);
    expect(book.basics.has("salt")).toBe(true);
  });
});

describe("covers", () => {
  it("handles plurals but not partial words", () => {
    expect(covers("onion", "onions")).toBe(true);
    expect(covers("egg", "eggs")).toBe(true);
    expect(covers("tomato", "tomatoes")).toBe(true);
    expect(covers("milk", "coconut milk")).toBe(false);
    expect(covers("pepper", "bell pepper")).toBe(false);
  });
});

describe("rankRecipes", () => {
  it("picks shakshuka for eggs, tomatoes, peppers, onion, garlic", () => {
    const r = rankRecipes(book, { have: ["Eggs", "Canned tomatoes", "Bell pepper", "Onion", "Garlic"] });
    expect(r[0].recipe.id).toBe("shakshuka");
    expect(r[0].missingRequired).toEqual([]);
  });

  it("prefers the recipe with fewer missing items", () => {
    const r = rankRecipes(book, { have: ["Potatoes", "Carrots", "Leek", "Onion"] });
    expect(r[0].recipe.id).toBe("kartoffelsuppe");
    expect(r[0].missingRequired).toEqual(["Vegetable stock", "Butter"]);
  });

  it("respects exclusions, avoid list and time limits", () => {
    const have = ["Eggs", "Canned tomatoes", "Bell pepper", "Onion", "Garlic", "Flour", "Milk"];
    expect(rankRecipes(book, { have, exclude: ["shakshuka"] })[0].recipe.id).not.toBe("shakshuka");
    expect(rankRecipes(book, { have, avoid: ["Eggs"] }).some((m) => m.recipe.ingredients.some((i) => i.key === "eggs"))).toBe(false);
    expect(rankRecipes(book, { have: ["Leek"], maxMinutes: 30 }).length).toBe(0);
  });

  it("returns nothing when no ingredient matches", () => {
    expect(rankRecipes(book, { have: ["Chocolate"] })).toEqual([]);
  });
});
