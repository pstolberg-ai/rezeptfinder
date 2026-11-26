import { describe, expect, it } from "vitest";
import { loadRecipeBook } from "@/lib/recipes";
import { rankRecipes, covers } from "@/lib/match";

const book = loadRecipeBook();

describe("recipe data", () => {
  it("loads and validates the spreadsheets", () => {
    expect(book.recipes.length).toBeGreaterThan(0);
    for (const r of book.recipes) expect(r.ingredients.length).toBeGreaterThan(0);
    expect(book.basics.has("salz")).toBe(true);
  });
});

describe("covers", () => {
  it("handles plurals and specific items", () => {
    expect(covers("zwiebeln", "zwiebel")).toBe(true);
    expect(covers("ei", "eier")).toBe(true);
    expect(covers("knoblauch", "lauch")).toBe(false);
    expect(covers("milch", "kokosmilch")).toBe(false);
  });
});

describe("rankRecipes", () => {
  it("picks shakshuka for eggs, tomatoes, peppers, onion, garlic", () => {
    const r = rankRecipes(book, { have: ["Eier", "Tomaten (Dose)", "Paprika", "Zwiebel", "Knoblauch"] });
    expect(r[0].recipe.id).toBe("shakshuka");
    expect(r[0].missingRequired).toEqual([]);
  });

  it("prefers the recipe with fewer missing items", () => {
    const r = rankRecipes(book, { have: ["Kartoffeln", "Karotten", "Lauch", "Zwiebel"] });
    expect(r[0].recipe.id).toBe("kartoffelsuppe");
    expect(r[0].missingRequired).toEqual(["Gemüsebrühe", "Butter"]);
  });

  it("respects exclusions, avoid list and time limits", () => {
    const have = ["Eier", "Tomaten (Dose)", "Paprika", "Zwiebel", "Knoblauch", "Mehl", "Milch"];
    expect(rankRecipes(book, { have, exclude: ["shakshuka"] })[0].recipe.id).not.toBe("shakshuka");
    expect(rankRecipes(book, { have, avoid: ["Eier"] }).some((m) => m.recipe.ingredients.some((i) => i.key === "eier"))).toBe(false);
    expect(rankRecipes(book, { have: ["Kartoffeln"], maxMinutes: 30 }).length).toBe(0);
  });

  it("returns nothing when no ingredient matches", () => {
    expect(rankRecipes(book, { have: ["Schokolade"] })).toEqual([]);
  });
});
