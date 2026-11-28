"use client";

import { useEffect, useRef, useState } from "react";
import RecipeCard from "./RecipeCard";
import type { useConversation } from "./useConversation";
import {
  canListen,
  createSpeaker,
  hasCloudVoice,
  listen,
  SentenceSplitter,
  unlockAudio,
  type ListenHandle,
  type Speaker,
} from "./voice";

type Status = "idle" | "listening" | "thinking" | "speaking" | "paused";

const LABEL: Record<Status, string> = {
  idle: "Tippen und loslegen",
  listening: "Ich höre zu …",
  thinking: "Ich überlege …",
  speaking: "Tippen zum Unterbrechen",
  paused: "Tippen zum Weitersprechen",
};

export default function VoiceView({
  convo,
  onUseText,
}: {
  convo: ReturnType<typeof useConversation>;
  onUseText: () => void;
}) {
  const [supported, setSupported] = useState(true);
  const [status, setStatus] = useState<Status>("idle");
  const [heard, setHeard] = useState("");
  const [micError, setMicError] = useState<string | null>(null);

  const active = useRef(false);
  const cloud = useRef(false);
  const listener = useRef<ListenHandle | null>(null);
  const speaker = useRef<Speaker | null>(null);
  const silentTries = useRef(0);
  // Latest convo in a ref so the voice loop callbacks never see stale state.
  const convoRef = useRef(convo);
  convoRef.current = convo;

  useEffect(() => {
    setSupported(canListen());
    hasCloudVoice().then((v) => (cloud.current = v));
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopAll() {
    listener.current?.abort();
    listener.current = null;
    speaker.current?.stop();
    speaker.current = null;
    convoRef.current.cancel();
  }

  function startListening() {
    if (!active.current) return;
    setStatus("listening");
    setHeard("");
    listener.current = listen({
      onInterim: setHeard,
      onError: (code) => {
        active.current = false;
        setStatus("idle");
        setMicError(
          code === "not-allowed" || code === "service-not-allowed"
            ? "Bitte erlaube den Zugriff aufs Mikrofon, dann klappt's."
            : "Das Mikrofon hat gerade nicht funktioniert. Versuch es nochmal.",
        );
      },
      onDone: (text) => {
        listener.current = null;
        if (!active.current) return;
        if (!text) {
          // Nothing said: try again a couple of times, then wait for a tap.
          if (silentTries.current++ < 2) return startListening();
          return setStatus("paused");
        }
        silentTries.current = 0;
        respond(text);
      },
    });
  }

  function respond(text: string) {
    setStatus("thinking");
    const s = createSpeaker(cloud.current);
    speaker.current = s;
    const splitter = new SentenceSplitter();
    let failed = false;
    s.onStart = () => speaker.current === s && setStatus("speaking");
    s.onFinished = () => {
      if (speaker.current !== s) return;
      speaker.current = null;
      if (failed) return setStatus("paused");
      startListening();
    };
    convoRef.current.send(text, {
      onDelta: (t) => splitter.push(t).forEach((sentence) => s.say(sentence)),
      onDone: (ok) => {
        if (speaker.current !== s) return;
        failed = !ok;
        splitter.flush().forEach((sentence) => s.say(sentence));
        s.end();
      },
    });
  }

  function onOrbTap() {
    setMicError(null);
    if (status === "idle" || status === "paused") {
      unlockAudio(); // must happen inside the tap for iOS
      active.current = true;
      silentTries.current = 0;
      startListening();
    } else if (status === "listening") {
      listener.current?.stop(); // finish now and send what was heard
    } else {
      // Interrupt the answer and listen right away.
      speaker.current?.stop();
      speaker.current = null;
      convoRef.current.cancel();
      startListening();
    }
  }

  function end() {
    active.current = false;
    stopAll();
    setStatus("idle");
    setHeard("");
  }

  const lastAssistant = [...convo.turns].reverse().find((t) => t.role === "assistant");
  const lastUser = [...convo.turns].reverse().find((t) => t.role === "user");
  const caption = status === "listening" ? heard : lastUser?.content;

  if (!supported) {
    return (
      <div className="voice unsupported">
        <p>
          Dieser Browser kann leider nicht zuhören. Am besten klappt es in Chrome, Edge oder Safari.
        </p>
        <button className="btn" onClick={onUseText}>
          Stattdessen schreiben
        </button>
      </div>
    );
  }

  return (
    <div className="voice">
      <div className="stage">
        <button
          className={`orb ${status}`}
          onClick={onOrbTap}
          aria-label={LABEL[status]}
          data-testid="orb"
        >
          <span className="ring r1" />
          <span className="ring r2" />
          <span className="core">
            <span className="bars" aria-hidden>
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </span>
        </button>
        <p className="status-label" aria-live="polite">
          {LABEL[status]}
        </p>
        {status !== "idle" && (
          <button className="link" onClick={end}>
            Gespräch beenden
          </button>
        )}
      </div>

      <div className="captions">
        {micError && <p className="error">{micError}</p>}
        {convo.error && <p className="error">{convo.error}</p>}
        {caption && <p className="said">„{caption}“</p>}
        {lastAssistant?.content && <p className="answer">{lastAssistant.content}</p>}
        {!caption && !lastAssistant && status === "idle" && (
          <p className="hint">
            Sag zum Beispiel: <em>„Ich hab noch Kartoffeln, Karotten und Lauch.“</em>
          </p>
        )}
      </div>

      {lastAssistant?.suggestion && (
        <RecipeCard key={lastAssistant.suggestion.recipe.id} match={lastAssistant.suggestion} />
      )}
    </div>
  );
}
