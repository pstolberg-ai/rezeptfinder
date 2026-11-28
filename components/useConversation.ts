"use client";

import { useCallback, useRef, useState } from "react";
import type { MatchView } from "./RecipeCard";

export type Turn = {
  role: "user" | "assistant";
  content: string;
  suggestion?: MatchView | null;
  alternatives?: MatchView[];
  pending?: boolean;
};

type Handlers = {
  /** Called for each piece of reply text as it streams in. */
  onDelta?: (text: string) => void;
  /** Called when the reply is complete (or failed). */
  onDone?: (ok: boolean) => void;
};

/** Shared conversation state for the voice and the text view. */
export function useConversation() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const suggested = useRef<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const update = (next: Turn[]) => {
    turnsRef.current = next;
    setTurns(next);
  };

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const send = useCallback(async (text: string, handlers: Handlers = {}) => {
    const content = text.trim();
    if (!content) return;
    cancel();
    setError(null);
    const history = turnsRef.current.filter((t) => !t.pending && t.content);
    const withUser: Turn[] = [...history, { role: "user", content }];
    const reply: Turn = { role: "assistant", content: "", pending: true };
    update([...withUser, reply]);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let ok = false;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: withUser.map(({ role, content }) => ({ role, content })),
          suggested: suggested.current,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error("Da ist gerade etwas schiefgegangen.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let current: Turn = { ...reply };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "meta") {
            current = { ...current, suggestion: event.suggestion, alternatives: event.alternatives };
            if (event.suggestion) suggested.current.push(event.suggestion.recipe.id);
          } else if (event.type === "delta") {
            current = { ...current, content: current.content + event.text };
            handlers.onDelta?.(event.text);
          } else if (event.type === "error") {
            throw new Error(event.message);
          } else if (event.type === "done") {
            current = { ...current, pending: false };
            ok = true;
          }
          update([...withUser, current]);
        }
      }
      if (!ok) throw new Error("Die Antwort ist abgebrochen.");
    } catch (e) {
      if (controller.signal.aborted) {
        // Interrupted by the user: keep whatever was said so far.
        const last = turnsRef.current.at(-1);
        if (last?.pending) update(last.content ? [...withUser, { ...last, pending: false }] : withUser);
      } else {
        setError(e instanceof Error ? e.message : "Fehler");
        update(withUser);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
      handlers.onDone?.(ok);
    }
  }, [cancel]);

  const reset = useCallback(() => {
    cancel();
    suggested.current = [];
    update([]);
    setError(null);
  }, [cancel]);

  return { turns, busy, error, send, cancel, reset };
}
