import { NextResponse } from "next/server";
import { getRecipeBook } from "@/lib/recipes";

export const runtime = "nodejs";

/** All recipes, e.g. for a "browse all" view or to check an import. */
export async function GET() {
  const { recipes } = getRecipeBook();
  return NextResponse.json({ count: recipes.length, recipes });
}
