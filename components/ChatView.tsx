"use client";

import { useEffect, useRef, useState } from "react";
import RecipeCard from "./RecipeCard";
import type { useConversation } from "./useConversation";

const EXAMPLES = [
  "Ich hab Eier, Tomaten und eine Paprika",
  "Kartoffeln, Karotten und Lauch",
  "Nudeln und Knoblauch, aber nur 15 Minuten Zeit",
];

export default function ChatView({ convo }: { convo: ReturnType<typeof useConversation> }) {
  const [input, setInput] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const { turns, busy, error, send } = convo;

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function submit(text: string) {
    if (!text.trim() || busy) return;
    setInput("");
    send(text);
  }

  return (
    <div className="chat">
      <div className="log" aria-live="polite">
        {turns.length === 0 && (
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} className="chip" onClick={() => submit(ex)}>
                {ex}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`turn ${t.role}`}>
            {(t.content || t.pending) && (
              <div className={`bubble ${t.pending && !t.content ? "typing" : ""}`}>
                {t.content || <span className="dots" aria-label="Ich überlege"><i /><i /><i /></span>}
              </div>
            )}
            {t.suggestion && <RecipeCard match={t.suggestion} />}
            {!t.pending && t.alternatives && t.alternatives.length > 0 && (
              <p className="alts">
                Auch möglich: {t.alternatives.map((a) => a.recipe.title).join(", ")}
              </p>
            )}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      {error && <p className="error">{error}</p>}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Was hast du da?"
          aria-label="Nachricht"
        />
        <button type="submit" className="send" disabled={busy || !input.trim()} aria-label="Senden">
          ↑
        </button>
      </form>
    </div>
  );
}
