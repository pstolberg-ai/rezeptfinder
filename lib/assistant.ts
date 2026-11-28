import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { RecipeBook } from "./recipes";
import { rankRecipes, type Match, covers } from "./match";
import { normalize } from "./normalize";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatResult = {
  reply: string;
  /** The recipe the app suggests, if any. */
  suggestion: Match | null;
  /** Runner-ups, for "or else ..." in the UI. */
  alternatives: Match[];
  /** What the app understood the user has. */
  understood: { have: string[]; avoid: string[] };
  mode: "claude" | "offline";
};

const MODEL = "claude-opus-5-5";
// Server-side fallback: if the model declines a request, the API retries on a suitable fallback model.
const BETAS = ["server-side-fallback-2026-07-01"];

const Extraction = z.object({
  have: z
    .array(z.string())
    .describe("Everything the user currently has at home, mapped to vocabulary names where possible."),
  avoid: z.array(z.string()).describe("Ingredients the user does not want or cannot eat."),
  wants_alternative: z
    .boolean()
    .describe("True if the user rejected the last suggestion or asks for something else."),
  max_minutes: z.number().nullable().describe("Time limit in minutes if the user named one, else null."),
  is_about_cooking: z
    .boolean()
    .describe("False for small talk or questions unrelated to what to cook."),
});
type Extraction = z.infer<typeof Extraction>;

let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic();
  return client;
}

function transcript(messages: ChatMessage[]): string {
  return messages
    .map((m) => `${m.role === "user" ? "User" : "App"}: ${m.content}`)
    .join("\n");
}

async function extract(ai: Anthropic, book: RecipeBook, messages: ChatMessage[]): Promise<Extraction> {
  const res = await ai.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: BETAS,
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Extraction) },
    system:
      "You read a conversation between a user and a recipe app and extract what the user has at home right now. " +
      "Accumulate ingredients across the whole conversation unless the user says something is gone. " +
      "Map each item to the closest name from the vocabulary when it clearly means the same thing " +
      '(e.g. "a few eggs" -> "Eier", "canned tomatoes" -> "Tomaten (Dose)", "Hühnchen" -> "Hähnchenbrust"). ' +
      "Keep items that have no match in the vocabulary as the user said them. " +
      "Do not invent ingredients the user did not mention.\n\n" +
      `Vocabulary: ${book.vocabulary.join(", ")}`,
    messages: [{ role: "user", content: transcript(messages) }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) {
    throw new Error(`Extraction failed (stop_reason: ${res.stop_reason})`);
  }
  return res.parsed_output;
}

function describeMatch(m: Match): string {
  const r = m.recipe;
  return [
    `- ${r.title} (id ${r.id}${r.minutes ? `, ${r.minutes} min` : ""})`,
    `  has: ${m.haveRequired.join(", ") || "-"}`,
    `  missing: ${m.missingRequired.join(", ") || "nothing"}`,
    m.haveOptional.length ? `  optional extras on hand: ${m.haveOptional.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function replySystemPrompt(ex: Extraction, ranked: Match[]): string {
  const context = !ex.is_about_cooking
    ? "The user is not asking about cooking right now. Answer briefly and steer back to what they have at home."
    : ranked.length === 0
      ? "No recipe in the collection fits what the user has. Say so kindly and ask what else is in the fridge or pantry."
      : `Recipes ranked by fit (the first one is the suggestion):\n${ranked.slice(0, 3).map(describeMatch).join("\n")}`;
  return (
    "You are a warm, cheerful kitchen helper in an app that suggests recipes from one family's own recipe collection. " +
    "The user may be talking to you by voice, and your reply is read aloud. " +
    "Reply in the user's language (German by default) in 2-3 short, natural spoken sentences, like a friend in the kitchen. " +
    "No lists, no markdown, no emojis, no parentheses. " +
    "Suggest only the first recipe from the ranking, mention in one phrase what is missing if anything, " +
    "and you may mention the runner-up in a half sentence. Never invent recipes that are not in the ranking. " +
    "The app shows the full recipe card on screen, so do not read out instructions or amounts. " +
    "You may end with a short question, e.g. whether that sounds good.\n\n" +
    `What the user has: ${ex.have.join(", ") || "nothing named yet"}\n` +
    (ex.avoid.length ? `Avoid: ${ex.avoid.join(", ")}\n` : "") +
    context
  );
}

/** Stream the spoken reply as text chunks. */
async function* streamReply(
  ai: Anthropic,
  messages: ChatMessage[],
  ex: Extraction,
  ranked: Match[],
): AsyncGenerator<string> {
  const stream = ai.beta.messages.stream({
    model: MODEL,
    max_tokens: 4000,
    betas: BETAS,
    fallbacks: "default",
    output_config: { effort: "low" },
    system: replySystemPrompt(ex, ranked),
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  });
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield event.delta.text;
    }
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") throw new Error("Reply was declined");
}

/** Keyword fallback when no API key is configured: find vocabulary words in the user's messages. */
function extractOffline(book: RecipeBook, messages: ChatMessage[]): Extraction {
  const text = normalize(messages.filter((m) => m.role === "user").map((m) => m.content).join(" "));
  const words = text.split(" ");
  const padded = ` ${text} `;
  const have = book.vocabulary.filter((name) => {
    const key = normalize(name);
    return padded.includes(` ${key} `) || words.some((w) => w.length >= 2 && covers(w, key));
  });
  const lastUser = normalize(messages.filter((m) => m.role === "user").at(-1)?.content ?? "");
  return {
    have,
    avoid: [],
    wants_alternative: /\b(was anderes|etwas anderes|nein|lieber nicht|noch was|andere)\b/.test(lastUser),
    max_minutes: null,
    is_about_cooking: true,
  };
}

function offlineReply(ranked: Match[]): string {
  const best = ranked[0];
  if (!best) return "Dazu habe ich leider noch kein passendes Rezept. Was hast du denn sonst noch da?";
  const missing = best.missingRequired.length
    ? ` Dir fehlt nur noch: ${best.missingRequired.join(", ")}.`
    : " Du hast alles da!";
  return `Wie wäre es mit ${best.recipe.title}?${missing}`;
}

export type ChatEvent =
  | ({ type: "meta" } & Omit<ChatResult, "reply">)
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

/** Run one chat turn, yielding the matched recipe first and then the reply text as it is written. */
export async function* chatStream(
  book: RecipeBook,
  messages: ChatMessage[],
  alreadySuggested: string[],
): AsyncGenerator<ChatEvent> {
  const ai = getClient();
  const ex = ai ? await extract(ai, book, messages) : extractOffline(book, messages);

  const ranked = ex.is_about_cooking
    ? rankRecipes(book, {
        have: ex.have,
        avoid: ex.avoid,
        // Only skip earlier suggestions when the user asked for something else.
        exclude: ex.wants_alternative ? alreadySuggested : [],
        maxMinutes: ex.max_minutes,
      })
    : [];

  yield {
    type: "meta",
    suggestion: ranked[0] ?? null,
    alternatives: ranked.slice(1, 3),
    understood: { have: ex.have, avoid: ex.avoid },
    mode: ai ? "claude" : "offline",
  };

  if (ai) {
    for await (const text of streamReply(ai, messages, ex, ranked)) yield { type: "delta", text };
  } else {
    yield { type: "delta", text: offlineReply(ranked) };
  }
  yield { type: "done" };
}
