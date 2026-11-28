"use client";

/**
 * Voice layer.
 *
 * Listening: the browser's speech recognition (Chrome, Edge, Safari incl. iOS). Free, no key.
 * Speaking:  ElevenLabs through /api/tts when ELEVENLABS_API_KEY is set on the server,
 *            otherwise the browser's built-in voice.
 *
 * The rest of the app only uses `listen()`, `createSpeaker()` and `SentenceSplitter`,
 * so another provider can be swapped in here without touching the UI.
 */

const LANG = "de-DE";

// ---------- Listening ----------

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function recognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => RecognitionLike) | null;
}

export function canListen(): boolean {
  return recognitionCtor() !== null;
}

export type ListenHandle = { stop(): void; abort(): void };

/**
 * Listen for one utterance. `onDone` gets the final text, or "" if nothing was said.
 * `onError` gets the browser's error code, e.g. "not-allowed" when the mic is blocked.
 */
export function listen(opts: {
  onInterim: (text: string) => void;
  onDone: (text: string) => void;
  onError?: (code: string) => void;
}): ListenHandle | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = LANG;
  r.interimResults = true;
  r.continuous = false;
  let text = "";
  let aborted = false;
  r.onresult = (e) => {
    text = "";
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
    opts.onInterim(text);
  };
  r.onerror = (e) => {
    if (e.error !== "no-speech" && e.error !== "aborted") opts.onError?.(e.error);
  };
  r.onend = () => {
    if (!aborted) opts.onDone(text.trim());
  };
  r.start();
  return {
    stop: () => r.stop(),
    abort: () => {
      aborted = true;
      r.abort();
    },
  };
}

// ---------- Sentence splitting ----------

/** Collects streamed text and hands out complete sentences, so speaking can start early. */
export class SentenceSplitter {
  private buffer = "";
  push(text: string): string[] {
    this.buffer += text;
    const out: string[] = [];
    const re = /[^.!?…]*[.!?…]+["“”»)]*\s+/g;
    let m: RegExpExecArray | null;
    let last = 0;
    while ((m = re.exec(this.buffer))) {
      out.push(m[0].trim());
      last = re.lastIndex;
    }
    this.buffer = this.buffer.slice(last);
    return out.filter(Boolean);
  }
  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = "";
    return rest ? [rest] : [];
  }
}

// ---------- Speaking ----------

export type Speaker = {
  /** Queue a sentence. */
  say(sentence: string): void;
  /** No more sentences will come for this reply. */
  end(): void;
  /** Stop talking immediately and drop the queue. */
  stop(): void;
  /** Called once everything queued has been spoken after end(). */
  onFinished: (() => void) | null;
  /** Called when the first sound of a reply starts. */
  onStart: (() => void) | null;
};

let cloudVoice: boolean | null = null;
/** Ask the server once whether ElevenLabs is configured. */
export async function hasCloudVoice(): Promise<boolean> {
  if (cloudVoice !== null) return cloudVoice;
  try {
    const res = await fetch("/api/tts");
    cloudVoice = res.ok && (await res.json()).enabled === true;
  } catch {
    cloudVoice = false;
  }
  return cloudVoice;
}

let audioEl: HTMLAudioElement | null = null;
/**
 * Must be called from a tap/click: unlocks audio playback on iOS/Safari,
 * which otherwise refuses to play sound that wasn't started by the user.
 */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.setAttribute("playsinline", "");
  }
  // A tiny silent clip played inside the gesture unlocks later playback.
  audioEl.src = silentWav();
  audioEl.play().catch(() => {});
  if ("speechSynthesis" in window) {
    // Same trick for the browser voice.
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
}

/** 0.05 s of silence as a WAV data URL. */
function silentWav(): string {
  const samples = 400;
  const buf = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples * 2, true);
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/** Speak one sentence with the browser voice and wait until it's done. */
function speakWithBrowser(sentence: string): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    const u = new SpeechSynthesisUtterance(sentence);
    u.lang = LANG;
    const voice = pickGermanVoice();
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export function createSpeaker(useCloud: boolean): Speaker {
  return useCloud && audioEl ? cloudSpeaker(audioEl) : browserSpeaker();
}

function browserSpeaker(): Speaker {
  const synth = window.speechSynthesis;
  let pending = 0;
  let ended = false;
  let started = false;
  let stopped = false;
  const speaker: Speaker = {
    onFinished: null,
    onStart: null,
    say(sentence) {
      if (stopped) return;
      const u = new SpeechSynthesisUtterance(sentence);
      u.lang = LANG;
      const voice = pickGermanVoice();
      if (voice) u.voice = voice;
      u.rate = 1.05;
      pending++;
      u.onstart = () => {
        if (!started) {
          started = true;
          speaker.onStart?.();
        }
      };
      const done = () => {
        pending--;
        if (ended && pending === 0 && !stopped) speaker.onFinished?.();
      };
      u.onend = done;
      u.onerror = done;
      synth.speak(u);
    },
    end() {
      ended = true;
      if (pending === 0 && !stopped) speaker.onFinished?.();
    },
    stop() {
      stopped = true;
      synth.cancel();
    },
  };
  return speaker;
}

function pickGermanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("de"));
  // Prefer the nicer voices where the system has them.
  const preferred = [/premium/i, /enhanced/i, /natural/i, /google/i, /anna/i, /helena/i, /petra/i];
  for (const re of preferred) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return voices[0];
}

function cloudSpeaker(audio: HTMLAudioElement): Speaker {
  // Each sentence is fetched as soon as it arrives, and played in order.
  const queue: Promise<{ text: string; url: string | null }>[] = [];
  const urls: string[] = [];
  let playing = false;
  let ended = false;
  let started = false;
  let stopped = false;
  const controller = new AbortController();

  const fetchClip = async (text: string): Promise<{ text: string; url: string | null }> => {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (!res.ok) return { text, url: null };
      const url = URL.createObjectURL(await res.blob());
      urls.push(url);
      return { text, url };
    } catch {
      return { text, url: null };
    }
  };

  const playNext = async () => {
    if (playing || stopped) return;
    const next = queue.shift();
    if (!next) {
      if (ended) speaker.onFinished?.();
      return;
    }
    playing = true;
    const item = await next;
    if (stopped) return;
    if (!item.url) {
      // ElevenLabs failed for this sentence: fall back to the browser voice so the reply isn't silent.
      if (!started) {
        started = true;
        speaker.onStart?.();
      }
      await speakWithBrowser(item.text);
    } else {
      const url = item.url;
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.src = url;
        audio.play().then(
          () => {
            if (!started) {
              started = true;
              speaker.onStart?.();
            }
          },
          () => resolve(),
        );
      });
    }
    playing = false;
    playNext();
  };

  const speaker: Speaker = {
    onFinished: null,
    onStart: null,
    say(sentence) {
      if (stopped) return;
      queue.push(fetchClip(sentence));
      playNext();
    },
    end() {
      ended = true;
      if (!playing && queue.length === 0) speaker.onFinished?.();
    },
    stop() {
      stopped = true;
      controller.abort();
      audio.pause();
      audio.onended = null;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      urls.forEach((u) => URL.revokeObjectURL(u));
    },
  };
  return speaker;
}
