"use client";

import { useState } from "react";

export type MatchView = {
  recipe: {
    id: string;
    title: string;
    description: string;
    servings: number | null;
    minutes: number | null;
    tags: string[];
    instructions: string;
    ingredients: { name: string; amount: string; optional: boolean }[];
  };
  coverage: number;
  missingRequired: string[];
};

export default function RecipeCard({ match }: { match: MatchView }) {
  const [open, setOpen] = useState(false);
  const { recipe } = match;
  const missing = new Set(match.missingRequired);
  const meta = [
    recipe.minutes ? `${recipe.minutes} Min.` : null,
    recipe.servings ? `${recipe.servings} Portionen` : null,
    ...recipe.tags,
  ].filter(Boolean);

  return (
    <article className="card">
      <header>
        <h2>{recipe.title}</h2>
        {recipe.description && <p className="desc">{recipe.description}</p>}
        {meta.length > 0 && <p className="meta">{meta.join(" · ")}</p>}
        <p className={`fit ${missing.size ? "partial" : "full"}`}>
          {missing.size
            ? `Es fehlt: ${match.missingRequired.join(", ")}`
            : "Du hast alles, was du brauchst"}
        </p>
      </header>
      <button className="toggle" onClick={() => setOpen(!open)}>
        {open ? "Rezept zuklappen" : "Ganzes Rezept zeigen"}
      </button>
      {open && (
        <div className="details">
          <h3>Zutaten</h3>
          <ul>
            {recipe.ingredients.map((i) => (
              <li key={i.name} className={missing.has(i.name) ? "missing" : ""}>
                {i.amount && <span className="amount">{i.amount}</span>} {i.name}
                {i.optional && <span className="opt"> (optional)</span>}
              </li>
            ))}
          </ul>
          <h3>Zubereitung</h3>
          <p className="steps">{recipe.instructions}</p>
        </div>
      )}
    </article>
  );
}
