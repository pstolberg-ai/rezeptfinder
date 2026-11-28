# Rezeptfinder

Tell the app what you have at home, and it suggests one recipe from a family's own recipe collection.

Live: https://rezeptfinder-black.vercel.app (deploys automatically from `main`).

- **Chat** in German (or any language): "Ich hab Eier, Tomaten und eine Paprika".
- **Voice**: mic button for speaking and a "read answers aloud" toggle, using the browser's built-in speech (Chrome, Edge, Safari).
- **Recipe card** with what's missing, the full ingredient list and the steps.

## How it works

```
user message ──► 1. Claude extracts what the user has   (structured output, mapped to the recipe vocabulary)
                 2. The app ranks every recipe            (plain code in lib/match.ts, no AI)
                 3. Claude writes a short, friendly reply (about the top-ranked recipe only)
```

The ranking is deterministic, so Claude can never suggest a recipe that isn't in the collection.
A recipe ranks higher the more of its *required* ingredients you have. Optional ingredients and kitchen basics (salt, oil, ...) don't count against a recipe.
Without an `ANTHROPIC_API_KEY` the app still works with simple keyword matching, handy for local testing.

## The recipe data

Three spreadsheets in [`data/`](data/), editable in Excel, Numbers or Google Sheets. Save them as CSV (comma or semicolon both work, UTF-8).

**`recipes.csv`**: one row per recipe

| column | example | notes |
|---|---|---|
| `id` | `kartoffelsuppe` | short unique name, no spaces |
| `title` | `Kartoffelsuppe` | |
| `description` | `Herzhafte Suppe für kalte Tage` | optional |
| `servings` | `4` | optional |
| `minutes` | `40` | optional, used for "only 20 minutes" |
| `tags` | `vegetarisch;schnell` | optional, separated by `;` |
| `instructions` | `Zwiebel würfeln ...` | the steps, as free text |

**`recipe_ingredients.csv`**: one row per ingredient of a recipe

| column | example | notes |
|---|---|---|
| `recipe_id` | `kartoffelsuppe` | must match an `id` in recipes.csv |
| `ingredient` | `Kartoffeln` | use the same spelling across recipes ("Zwiebel", not sometimes "Zwiebeln") |
| `amount` | `800 g` | free text, optional |
| `optional` | `ja` | leave empty for required ingredients |

**`basics.csv`**: ingredients assumed to be in every kitchen (salt, pepper, oil, ...).

### Importing her recipes

1. Replace the placeholder rows in `data/recipes.csv` and `data/recipe_ingredients.csv` with hers.
2. Run `npm test`. It checks that every ingredient row points to an existing recipe, every recipe has ingredients, and ids are unique, and tells you the row number if something's off.
3. Commit and push. Vercel redeploys automatically.

`GET /api/recipes` returns everything the app has loaded, as a quick check after deploying.

## Running locally

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
npm test                     # data checks and matching tests
```

## Hosting (Vercel, free)

1. Import this repo at [vercel.com/new](https://vercel.com/new) (framework: Next.js, no settings to change).
2. Add the environment variable `ANTHROPIC_API_KEY`.
3. Deploy. The only running cost is the Claude API: two short calls per message, roughly a cent or two each.

To keep it private to the family, turn on Vercel's password protection or share the URL only with them.

## Voice (phase 2)

All voice code lives in [`components/voice.ts`](components/voice.ts) behind two functions, `useSpeechInput` and `speak`. Today they use the free browser speech APIs. For a more natural voice, swap that file for a cloud speech-to-text and text-to-speech provider; the chat logic and the `/api/chat` endpoint (text in, text out) stay the same.

## Code map

| file | what |
|---|---|
| `lib/recipes.ts` | loads and validates the CSVs |
| `lib/match.ts` | scores recipes against what the user has |
| `lib/assistant.ts` | the two Claude calls, plus the offline fallback |
| `app/api/chat/route.ts` | chat endpoint |
| `components/Chat.tsx` | chat UI |
| `components/RecipeCard.tsx` | recipe card |
| `components/voice.ts` | speech input and output |
