import { NextResponse } from "next/server";
import { z } from "zod";
import { chat } from "@/lib/assistant";
import { getRecipeBook } from "@/lib/recipes";

export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) }))
    .min(1)
    .max(40),
  suggested: z.array(z.string()).max(50).default([]),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  try {
    const result = await chat(getRecipeBook(), parsed.data.messages, parsed.data.suggested);
    return NextResponse.json(result);
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Da ist gerade etwas schiefgegangen. Versuch es bitte gleich nochmal." },
      { status: 500 },
    );
  }
}
