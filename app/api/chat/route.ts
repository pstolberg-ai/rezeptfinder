import { NextResponse } from "next/server";
import { z } from "zod";
import { chatStream } from "@/lib/assistant";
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

/**
 * Chat endpoint. Responds with newline-delimited JSON events:
 *   {"type":"meta", suggestion, alternatives, understood, mode}
 *   {"type":"delta","text":"..."}   (repeated, the reply as it is written)
 *   {"type":"done"}  or  {"type":"error","message":"..."}
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  const { messages, suggested } = parsed.data;
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      try {
        for await (const event of chatStream(getRecipeBook(), messages, suggested)) send(event);
      } catch (err) {
        console.error(err);
        send({ type: "error", message: "Da ist gerade etwas schiefgegangen. Versuch es bitte gleich nochmal." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
