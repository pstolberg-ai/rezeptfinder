"use client";

import { useState } from "react";

export type MatchView = {
  recipe: {
    id: string;
    title: string;
    emoji?: string;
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
  const pct = Math.round(match.coverage * 100);

  return (
    <article className="card">
      <div className="card-top">
        <div className="emoji" aria-hidden>
          {recipe.emoji || "🍽️"}
        </div>
        <div className="card-head">
          <h2>{recipe.title}</h2>
          {recipe.description && <p className="desc">{recipe.description}</p>}
          <div className="pills">
            {recipe.minutes && <span className="pill">⏱ {recipe.minutes} min</span>}
            {recipe.servings && <span className="pill">👥 {recipe.servings}</span>}
            {recipe.tags.map((t) => (
              <span key={t} className="pill">
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="fit">
        <div className="meter" aria-hidden>
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className={missing.size ? "partial" : "full"}>
          {missing.size ? `Missing: ${match.missingRequired.join(", ")}` : "You have everything"}
        </p>
      </div>

      <button className="toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide recipe" : "See full recipe"}
      </button>
      {open && (
        <div className="details">
          <h3>Ingredients</h3>
          <ul>
            {recipe.ingredients.map((i) => (
              <li key={i.name} className={missing.has(i.name) ? "missing" : ""}>
                <span className="amount">{i.amount}</span>
                <span>
                  {i.name}
                  {i.optional && <span className="opt"> · optional</span>}
                </span>
              </li>
            ))}
          </ul>
          <h3>Method</h3>
          <p className="steps">{recipe.instructions}</p>
        </div>
      )}
    </article>
  );
}
