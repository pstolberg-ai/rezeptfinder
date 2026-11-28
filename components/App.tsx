"use client";

import { useState } from "react";
import ChatView from "./ChatView";
import VoiceView from "./VoiceView";
import { useConversation } from "./useConversation";

type Mode = "voice" | "text";

export default function App() {
  const [mode, setMode] = useState<Mode>("voice");
  const convo = useConversation();

  return (
    <main className="page">
      <header className="header">
        <div className="brand">
          <span className="logo" aria-hidden>
            🥘
          </span>
          <div>
            <h1>Recipe Finder</h1>
            <p>Tell me what you have. I’ll pick a recipe.</p>
          </div>
        </div>
        <div className="switch" role="tablist" aria-label="Input">
          <button role="tab" aria-selected={mode === "voice"} onClick={() => setMode("voice")}>
            Talk
          </button>
          <button role="tab" aria-selected={mode === "text"} onClick={() => setMode("text")}>
            Type
          </button>
        </div>
      </header>
      {mode === "voice" ? (
        <VoiceView convo={convo} onUseText={() => setMode("text")} />
      ) : (
        <ChatView convo={convo} />
      )}
    </main>
  );
}
