"use client";

import { useEffect, useRef, useState } from "react";
import RecipeCard, { type MatchView } from "./RecipeCard";
import { useSpeechInput, speak, stopSpeaking, canSpeak } from "./voice";

type Turn = {
  role: "user" | "assistant";
  content: string;
  suggestion?: MatchView | null;
  alternatives?: MatchView[];
};

const EXAMPLES = [
  "Ich hab Eier, Tomaten und eine Paprika",
  "Kartoffeln, Karotten und Lauch",
  "Nudeln und Knoblauch, aber nur 15 Minuten Zeit",
];

export default function Chat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readAloud, setReadAloud] = useState(false);
  const [speakable, setSpeakable] = useState(false);
  const suggested = useRef<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);

  const speech = useSpeechInput((text) => send(text));

  useEffect(() => setSpeakable(canSpeak()), []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    stopSpeaking();
    setError(null);
    setInput("");
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.map(({ role, content }) => ({ role, content })),
          suggested: suggested.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Fehler");
      if (data.suggestion) suggested.current.push(data.suggestion.recipe.id);
      setTurns([
        ...next,
        {
          role: "assistant",
          content: data.reply,
          suggestion: data.suggestion,
          alternatives: data.alternatives,
        },
      ]);
      if (readAloud) speak(data.reply);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
      setTurns(turns);
      setInput(content);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="chat">
      <div className="log" aria-live="polite">
        {turns.length === 0 && (
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} className="chip" onClick={() => send(ex)}>
                {ex}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`turn ${t.role}`}>
            <div className="bubble">{t.content}</div>
            {t.suggestion && <RecipeCard match={t.suggestion} />}
            {t.alternatives && t.alternatives.length > 0 && (
              <p className="alts">
                Auch möglich: {t.alternatives.map((a) => a.recipe.title).join(", ")}
              </p>
            )}
          </div>
        ))}
        {busy && (
          <div className="turn assistant">
            <div className="bubble typing">Ich schau mal nach …</div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      {error && <p className="error">{error}</p>}

      <div className="footer">
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        {speech.supported && (
          <button
            type="button"
            className={`mic ${speech.listening ? "on" : ""}`}
            onClick={speech.listening ? speech.stop : speech.start}
            aria-label={speech.listening ? "Zuhören beenden" : "Sprechen"}
            title={speech.listening ? "Zuhören beenden" : "Sprechen"}
          >
            {speech.listening ? "■" : "🎤"}
          </button>
        )}
        <input
          value={speech.listening ? speech.interim || "Ich höre zu …" : input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Was hast du da?"
          disabled={busy || speech.listening}
          aria-label="Nachricht"
        />
        <button type="submit" className="send" disabled={busy || !input.trim()}>
          Los
        </button>
      </form>
      {speakable && (
        <label className="aloud">
          <input
            type="checkbox"
            checked={readAloud}
            onChange={(e) => {
              setReadAloud(e.target.checked);
              if (!e.target.checked) stopSpeaking();
            }}
          />
          Antworten vorlesen
        </label>
      )}
      </div>
    </section>
  );
}
