"use client";

/**
 * Voice layer, phase 1: the browser's built-in speech recognition and speech synthesis.
 * Free and needs no keys. Works best in Chrome, Edge and Safari (iOS/macOS).
 *
 * Phase 2 can swap this file for a better provider (e.g. a cloud speech-to-text and a
 * natural-sounding text-to-speech voice) without touching the chat logic: the chat only
 * calls `useSpeechInput(onFinalText)` and `speak(text)`.
 */

import { useCallback, useEffect, useRef, useState } from "react";

const LANG = "de-DE";

// Minimal typing for the Web Speech API, which is not in TypeScript's DOM lib everywhere.
type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function getRecognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => RecognitionLike) | null;
}

export function useSpeechInput(onFinalText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const rec = useRef<RecognitionLike | null>(null);
  const finalText = useRef("");
  const callback = useRef(onFinalText);
  callback.current = onFinalText;

  useEffect(() => setSupported(getRecognitionCtor() !== null), []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    stopSpeaking();
    const r = new Ctor();
    r.lang = LANG;
    r.interimResults = true;
    r.continuous = false;
    finalText.current = "";
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setInterim(text);
      if (e.results[e.results.length - 1].isFinal) finalText.current = text;
    };
    r.onend = () => {
      setListening(false);
      setInterim("");
      if (finalText.current.trim()) callback.current(finalText.current);
    };
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  }, []);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { supported, listening, interim, start, stop };
}

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANG;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("de"));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
