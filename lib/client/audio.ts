"use client";
import { sttLanguageParams } from "../languages";
import { closeWav, wavReader } from "./pcm";
// Browser audio: microphone, level meter, recording, live transcript and question playback.
// Kept as module singletons so the unlocked AudioContext and microphone survive the client-side
// navigation from Setup to the Interview screen (needed for autoplay on Safari).

let ctx: AudioContext | null = null;
let stream: MediaStream | null = null;
let streamDeviceId: string | null = null;

export type SupportResult = { ok: true; browser: string; mobile: boolean } | { ok: false; reason: string; browser: string };

/** Spec: supported = current Chrome, Edge and Safari. (Phones supported too, per DECISIONS.md #9.) */
export function checkSupport(): SupportResult {
  if (typeof window === "undefined") return { ok: false, reason: "No browser", browser: "unknown" };
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  let browser = "unknown";
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = "Edge";
  else if (/Firefox|FxiOS/.test(ua)) browser = "Firefox";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/SamsungBrowser/.test(ua)) browser = "Samsung Internet";
  else if (/CriOS|Chrome\//.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = "Safari";
  else if (/iPhone|iPad/.test(ua)) browser = "Safari"; // in-app webviews on iOS use WebKit

  const supported = ["Chrome", "Edge", "Safari"].includes(browser);
  const features =
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== "undefined" &&
    typeof (window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) !== "undefined" &&
    typeof window.AudioWorkletNode !== "undefined" &&
    typeof window.WebSocket !== "undefined";

  if (!window.isSecureContext) return { ok: false, browser, reason: "This page must be opened over HTTPS to use the microphone." };
  if (!supported) return { ok: false, browser, reason: `${browser === "unknown" ? "This browser" : browser} isn't supported. Please open LLMterview in a current version of Chrome, Edge or Safari.` };
  if (!features) return { ok: false, browser, reason: `This version of ${browser} is missing features LLMterview needs. Please update ${browser} to the latest version.` };
  return { ok: true, browser, mobile };
}

export function audioContext(): AudioContext {
  if (!ctx || ctx.state === "closed") {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
  }
  return ctx;
}

/** Call from a click handler so later playback isn't blocked by autoplay rules. */
export async function unlockAudio() {
  const c = audioContext();
  if (c.state !== "running") await c.resume().catch(() => {});
  // Play one silent frame: required by iOS Safari
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start(0);
}

export function isAudioUnlocked() {
  return !!ctx && ctx.state === "running";
}

export type MicError = "denied" | "notfound" | "busy" | "insecure" | "unknown";

export async function getMic(deviceId?: string | null): Promise<{ ok: true; stream: MediaStream } | { ok: false; error: MicError; detail: string }> {
  if (stream && stream.active && (deviceId ?? null) === streamDeviceId) return { ok: true, stream };
  stopMic();
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    stream = s;
    streamDeviceId = deviceId ?? null;
    return { ok: true, stream: s };
  } catch (e) {
    const name = (e as DOMException)?.name ?? "";
    const detail = (e as Error)?.message ?? String(e);
    if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return { ok: false, error: "denied", detail };
    if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return { ok: false, error: "notfound", detail };
    if (name === "NotReadableError" || name === "AbortError" || name === "TrackStartError") return { ok: false, error: "busy", detail };
    return { ok: false, error: "unknown", detail };
  }
}

export function currentMic() {
  return stream && stream.active ? stream : null;
}

export function stopMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  streamDeviceId = null;
}

export async function listMics(): Promise<MediaDeviceInfo[]> {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  } catch {
    return [];
  }
}

export const VOICE_BASELINE_KEY = "llmt-voice-baseline";

/**
 * Measures loudness every 50 ms (dBFS of the frame). Used for the "shouting" check: the mic check gives the
 * candidate's normal level, and each answer is compared with it. Runs on a timer so it keeps going in a hidden tab.
 */
export function startLoudness(s: MediaStream): { stop: () => number[] } {
  const c = audioContext();
  const src = c.createMediaStreamSource(s);
  const an = c.createAnalyser();
  an.fftSize = 2048;
  src.connect(an);
  const data = new Float32Array(an.fftSize);
  const frames: number[] = [];
  const id = window.setInterval(() => {
    an.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    frames.push(rms > 0 ? Math.round(20 * Math.log10(rms) * 10) / 10 : -100);
    if (frames.length > 20 * 60 * 10) frames.shift(); // cap at 10 minutes
  }, 50);
  return {
    stop: () => {
      window.clearInterval(id);
      try {
        src.disconnect();
      } catch {}
      return frames;
    },
  };
}

/** Calls onLevel(0..1) ~30x per second. Returns a stop function. */
export function watchLevel(s: MediaStream, onLevel: (v: number) => void): () => void {
  const c = audioContext();
  const src = c.createMediaStreamSource(s);
  const an = c.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const data = new Float32Array(an.fftSize);
  let raf = 0;
  let last = 0;
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (t - last < 33) return;
    last = t;
    an.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    onLevel(Math.min(1, rms * 9));
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    try {
      src.disconnect();
    } catch {}
  };
}

const STALL_MS = 10000;

/**
 * Plays a WAV while it's still arriving (spec I4, DECISIONS.md #75). `done` gives the whole clip for replays,
 * null if stopped, and rejects if the sound breaks off.
 */
export function playStream(body: ReadableStream<Uint8Array>, onLevel?: (v: number) => void): { done: Promise<ArrayBuffer | null>; stop: () => void } {
  const c = audioContext();
  const reader = body.getReader();
  const an = c.createAnalyser();
  an.fftSize = 512;
  an.connect(c.destination);
  const data = new Float32Array(an.fftSize);
  const playing = new Set<AudioBufferSourceNode>();
  let stopped = false;
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    an.getFloatTimeDomainData(data);
    let s = 0;
    for (let i = 0; i < data.length; i++) s += data[i] * data[i];
    onLevel?.(Math.min(1, Math.sqrt(s / data.length) * 6));
  };
  const halt = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    reader.cancel().catch(() => {});
    for (const s of playing) {
      try {
        s.stop();
      } catch {}
    }
    an.disconnect();
    onLevel?.(0);
  };
  const next = () => {
    let t = 0;
    return Promise.race([reader.read(), new Promise<never>((_, no) => (t = window.setTimeout(() => no(new Error("The audio stalled")), STALL_MS)))]).finally(() => clearTimeout(t));
  };
  const done = (async () => {
    if (c.state !== "running") await c.resume().catch(() => {});
    if (onLevel) tick();
    const samples = wavReader(c.sampleRate);
    const parts: Uint8Array[] = [];
    let at = 0; // when the next piece starts, in whole device samples
    let ended: Promise<void> = Promise.resolve();
    try {
      for (;;) {
        const r = await next();
        if (stopped) return null;
        if (r.done) break;
        parts.push(r.value);
        const pcm = samples(r.value);
        if (!pcm.length) continue;
        const buf = c.createBuffer(1, pcm.length, c.sampleRate);
        buf.getChannelData(0).set(pcm);
        const src = c.createBufferSource();
        src.buffer = buf;
        src.connect(an);
        if (at < c.currentTime * c.sampleRate) at = Math.max(at, Math.ceil((c.currentTime + 0.3) * c.sampleRate)); // a short cushion against network jitter
        src.start(at / c.sampleRate);
        at += pcm.length;
        playing.add(src);
        ended = new Promise((resolve) => {
          src.onended = () => {
            playing.delete(src);
            resolve();
          };
        });
      }
    } catch (e) {
      if (stopped) return null;
      halt();
      throw e;
    }
    await ended;
    if (stopped) return null;
    halt();
    return closeWav(parts);
  })();
  return { done, stop: halt };
}

/** Plays MP3/any decodable bytes through the unlocked AudioContext. */
export function playAudio(bytes: ArrayBuffer, onLevel?: (v: number) => void): { done: Promise<void>; stop: () => void } {
  const c = audioContext();
  let src: AudioBufferSourceNode | null = null;
  let stopped = false;
  let raf = 0;
  const done = (async () => {
    if (c.state !== "running") await c.resume().catch(() => {});
    const buf = await c.decodeAudioData(bytes.slice(0));
    if (stopped) return;
    src = c.createBufferSource();
    src.buffer = buf;
    const an = c.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    an.connect(c.destination);
    const data = new Float32Array(an.fftSize);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      an.getFloatTimeDomainData(data);
      let s = 0;
      for (let i = 0; i < data.length; i++) s += data[i] * data[i];
      onLevel?.(Math.min(1, Math.sqrt(s / data.length) * 6));
    };
    if (onLevel) tick();
    await new Promise<void>((resolve) => {
      src!.onended = () => resolve();
      src!.start();
    });
    cancelAnimationFrame(raf);
    onLevel?.(0);
  })();
  return {
    done,
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        src?.stop();
      } catch {}
    },
  };
}

// ---------------- Recording + live transcript ----------------

const WORKLET = `
class PcmDown extends AudioWorkletProcessor {
  constructor(opts) { super(); this.ratio = sampleRate / 16000; this.acc = 0; this.n = 0; this.pos = 0; this.out = new Int16Array(1600); this.o = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i]; this.n++; this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        let v = this.acc / this.n; this.acc = 0; this.n = 0;
        v = Math.max(-1, Math.min(1, v));
        this.out[this.o++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.o === this.out.length) { this.port.postMessage(this.out.buffer.slice(0)); this.o = 0; }
      }
    }
    return true;
  }
}
registerProcessor('pcm-down', PcmDown);
`;
let workletLoaded: Promise<void> | null = null;

function pickMime() {
  const opts = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const m of opts) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return "";
}

export interface Recording {
  stop: () => Promise<{ blob: Blob; mime: string; seconds: number; liveSeconds: number }>;
  cancel: () => void;
}

export interface LiveCallbacks {
  onTranscript: (finalText: string, interim: string) => void;
  onLiveError: (msg: string) => void;
}

/**
 * Starts recording the answer. Recording begins right as the question finishes playing, so the
 * recording timeline doubles as "time to start" (first word) and "answer length" (to Done).
 * The live transcript is display-only; the saved transcript comes from re-transcribing the full recording.
 */
export async function startRecording(s: MediaStream, live: { token: string; languages: string[]; terms: string[] } | null, cb: LiveCallbacks): Promise<Recording> {
  const c = audioContext();
  if (c.state !== "running") await c.resume().catch(() => {});
  const mime = pickMime();
  const rec = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const t0 = performance.now();
  rec.start(1000);

  // Live transcript (best effort)
  let ws: WebSocket | null = null;
  let node: AudioWorkletNode | null = null;
  let src: MediaStreamAudioSourceNode | null = null;
  let liveStart = 0;
  let liveEnd = 0;
  let finals = "";
  if (live) {
    try {
      if (!workletLoaded) {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
        workletLoaded = c.audioWorklet.addModule(url);
      }
      await workletLoaded;
      const q = new URLSearchParams([
        ["model", "nova-3"],
        ["encoding", "linear16"],
        ["sample_rate", "16000"],
        ["channels", "1"],
        ["interim_results", "true"],
        ["filler_words", "true"],
        ["smart_format", "true"],
        ["punctuate", "true"],
        ...sttLanguageParams(live.languages, live.terms),
      ]);
      ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${q}`, ["bearer", live.token]);
      ws.binaryType = "arraybuffer";
      const pending: ArrayBuffer[] = [];
      ws.onopen = () => {
        liveStart = performance.now();
        for (const p of pending.splice(0)) ws!.send(p);
      };
      ws.onmessage = (ev) => {
        try {
          const m = JSON.parse(typeof ev.data === "string" ? ev.data : "");
          if (m.type !== "Results") return;
          const text: string = m.channel?.alternatives?.[0]?.transcript ?? "";
          if (m.is_final) {
            if (text) finals = (finals ? finals + " " : "") + text;
            cb.onTranscript(finals, "");
          } else cb.onTranscript(finals, text);
        } catch {}
      };
      ws.onerror = () => cb.onLiveError("Live transcript unavailable. Your answer is still being recorded.");
      ws.onclose = (e) => {
        liveEnd = performance.now();
        if (e.code !== 1000 && e.code !== 1005) cb.onLiveError("Live transcript paused. Your answer is still being recorded.");
      };
      src = c.createMediaStreamSource(s);
      node = new AudioWorkletNode(c, "pcm-down");
      node.port.onmessage = (e) => {
        if (ws?.readyState === WebSocket.OPEN) ws.send(e.data);
        else if (ws?.readyState === WebSocket.CONNECTING) pending.push(e.data);
      };
      src.connect(node);
      // AudioWorklet must be pulled by the graph; route to a muted gain
      const mute = c.createGain();
      mute.gain.value = 0;
      node.connect(mute).connect(c.destination);
    } catch {
      cb.onLiveError("Live transcript unavailable. Your answer is still being recorded.");
    }
  } else {
    cb.onLiveError("Live transcript unavailable. Your answer is still being recorded.");
  }

  const teardownLive = () => {
    try {
      src?.disconnect();
      node?.disconnect();
    } catch {}
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "CloseStream" }));
      } catch {}
      setTimeout(() => ws?.close(1000), 400);
    } else ws?.close();
    if (!liveEnd) liveEnd = performance.now();
  };

  return {
    stop: () =>
      new Promise((resolve) => {
        const seconds = (performance.now() - t0) / 1000;
        teardownLive();
        rec.onstop = () => {
          const type = rec.mimeType || mime || "audio/webm";
          resolve({ blob: new Blob(chunks, { type }), mime: type, seconds, liveSeconds: liveStart ? (liveEnd - liveStart) / 1000 : 0 });
        };
        if (rec.state !== "inactive") rec.stop();
        else rec.onstop?.(new Event("stop"));
      }),
    cancel: () => {
      teardownLive();
      try {
        if (rec.state !== "inactive") rec.stop();
      } catch {}
    },
  };
}
