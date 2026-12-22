import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { col } from "./firebase";
import { addCost } from "./data";
import { env } from "./env";
import { anthropicCost, MODELS, sttCost, ttsCost } from "../pricing";
import { addFillers, meanConfidence, sttLanguageParams, textOf, unexpectedLanguage } from "../languages";
import { hasUnsureWord, unclearParts } from "../speech";
import type { AiStep, Unclear, Word } from "../types";

export class AiError extends Error {
  constructor(
    message: string,
    public step: AiStep,
  ) {
    super(message);
  }
}

let client: Anthropic | null = null;
function anthropic() {
  if (!client) client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), maxRetries: 0 });
  return client;
}

const clip = (s: string, n = 20000) => (s.length > n ? s.slice(0, n) + `…[${s.length - n} more chars]` : s);

/** Saves one AI call log row (spec: AI call log record). Never throws. */
export async function logAiCall(row: {
  interviewId: string | null;
  uid: string | null;
  step: AiStep;
  promptVersion: string | null;
  model: string;
  input: string;
  output: string | null;
  responseMs: number;
  costUsd: number;
  error: string | null;
}) {
  try {
    await col.aiCalls().add({ ...row, input: clip(row.input), output: row.output ? clip(row.output) : null, createdAt: new Date().toISOString() });
    await addCost(row.interviewId, row.costUsd);
  } catch (e) {
    console.error("Failed to log AI call", e);
  }
}

interface Ctx {
  interviewId: string | null;
  uid: string | null;
}

/** Calls Claude and returns parsed JSON. Logged; throws AiError on failure or timeout. */
export async function claudeJson<T>(
  ctx: Ctx,
  opts: {
    step: AiStep;
    promptVersion: string;
    model: string;
    system: string;
    user: string;
    maxTokens: number;
    timeoutMs: number;
    validate: (x: unknown) => T;
    /** Claude 5.5 models think by default, and thinking counts toward max_tokens. */
    reasoning?: { effort: "low" | "medium" | "high"; thinking: "off" | "adaptive" };
  },
): Promise<T> {
  const t0 = Date.now();
  const input = `SYSTEM:\n${opts.system}\n\nUSER:\n${opts.user}`;
  let raw: string | null = null;
  let cost = 0;
  try {
    const r = opts.reasoning ?? { effort: "medium", thinking: "adaptive" };
    const thinking = r.thinking === "adaptive" ? { type: "adaptive" } : opts.model.startsWith("claude-sonnet") ? { type: "between_tools" } : { type: "disabled" };
    const body = {
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: "user" as const, content: opts.user }],
      thinking,
      output_config: { effort: r.effort },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await anthropic().messages.create(body as any, { timeout: opts.timeoutMs });
    cost = anthropicCost(opts.model, res.usage.input_tokens, res.usage.output_tokens);
    raw = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (!raw.trim()) {
      throw new Error(`Empty reply (stop_reason: ${res.stop_reason}, output tokens: ${res.usage.output_tokens}, blocks: ${res.content.map((b) => b.type).join(",") || "none"})`);
    }
    const parsed = parseJsonLoose(raw);
    const value = opts.validate(parsed);
    await logAiCall({ ...ctx, step: opts.step, promptVersion: opts.promptVersion, model: opts.model, input, output: raw, responseMs: Date.now() - t0, costUsd: cost, error: null });
    return value;
  } catch (e) {
    const msg = describeError(e);
    await logAiCall({ ...ctx, step: opts.step, promptVersion: opts.promptVersion, model: opts.model, input, output: raw, responseMs: Date.now() - t0, costUsd: cost, error: msg });
    throw new AiError(msg, opts.step);
  }
}

function parseJsonLoose(s: string): unknown {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : s;
  const start = body.search(/[[{]/);
  const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
  if (start < 0 || end < start) throw new Error("The AI reply was not in the expected format.");
  return JSON.parse(body.slice(start, end + 1));
}

function describeError(e: unknown): string {
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (e instanceof Anthropic.APIError) return `${e.status ?? ""} ${e.message}`.trim();
  if (e instanceof Error) return e.name === "AbortError" || e.name === "TimeoutError" ? "timeout" : e.message;
  return String(e);
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
}

interface Heard {
  transcript: string;
  words: Word[];
  durationSec: number | null;
}

/** One pre-recorded transcription with word timings (Deepgram Nova-3). `note` names an extra pass in the log. */
async function listen(ctx: Ctx, audio: ArrayBuffer, mime: string, audioRef: string, languageParams: [string, string][], note = "pre-recorded"): Promise<Heard> {
  const t0 = Date.now();
  const params = new URLSearchParams([["model", MODELS.stt], ["filler_words", "true"], ["smart_format", "true"], ["punctuate", "true"], ...languageParams]);
  const cost = (sec: number) => sttCost(sec, false, { multilingual: params.get("language") === "multi", terms: params.has("keyterm") });
  const log = { ...ctx, step: "transcription" as const, promptVersion: null, model: `${MODELS.stt} (${note})`, input: `${audioRef} [${languageParams.map(([k, v]) => `${k}=${v}`).join("&")}]` };
  let durationSec: number | null = null;
  try {
    const res = await fetchWithTimeout(
      `https://api.deepgram.com/v1/listen?${params}`,
      {
        method: "POST",
        headers: { Authorization: `Token ${env("DEEPGRAM_API_KEY")}`, "Content-Type": mime || "application/octet-stream" },
        body: audio,
      },
      25000,
    );
    if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = (await res.json()) as {
      metadata?: { duration?: number };
      results?: { channels?: { alternatives?: { transcript?: string; words?: { word: string; punctuated_word?: string; start: number; end: number; confidence?: number; language?: string }[] }[] }[] };
    };
    durationSec = j.metadata?.duration ?? null;
    const alt = j.results?.channels?.[0]?.alternatives?.[0];
    const transcript = (alt?.transcript ?? "").trim();
    const words: Word[] = (alt?.words ?? []).map((w) => ({
      w: w.punctuated_word ?? w.word,
      start: w.start,
      end: w.end,
      ...(typeof w.confidence === "number" ? { c: Math.round(w.confidence * 100) / 100 } : {}),
      ...(w.language && !w.language.startsWith("en") ? { l: w.language } : {}),
    }));
    await logAiCall({ ...log, output: transcript, responseMs: Date.now() - t0, costUsd: cost(durationSec ?? 0), error: null });
    return { transcript, words, durationSec };
  } catch (e) {
    const msg = describeError(e);
    await logAiCall({ ...log, output: null, responseMs: Date.now() - t0, costUsd: cost(durationSec ?? 0), error: msg });
    throw new AiError(msg, "transcription");
  }
}

/** Below this, English words may really be another language. */
const SURE_ENGLISH = 0.75;

/**
 * Transcribes an answer, with filler words kept (DECISIONS.md #66).
 * English only: one pass with the expected words. If nothing or very little was understood, a second pass
 * checks whether the answer was in another language, since English mode hears Hebrew as silence.
 * Other languages on: a multilingual pass for the words, plus an English pass for "um" and "uh".
 * `unexpected` is set when the answer is in a language that isn't turned on.
 * `unclear` lists what may have been misheard. In English only, the second pass for it runs just when a word is unsure (#81).
 */
export async function transcribe(
  ctx: Ctx,
  audio: ArrayBuffer,
  mime: string,
  audioRef: string,
  opts: { languages?: string[]; terms?: string[] } = {},
): Promise<Heard & { unexpected: string | null; unclear: Unclear[] }> {
  const languages = opts.languages ?? [];
  const terms = opts.terms ?? [];
  if (languages.length) {
    const [main, english] = await Promise.all([
      listen(ctx, audio, mime, audioRef, sttLanguageParams(languages, terms)),
      listen(ctx, audio, mime, audioRef, [["language", "en"]], "filler words").catch(() => null), // only the filler count suffers
    ]);
    const words = addFillers(main.words, english?.words ?? []);
    return { ...main, words, transcript: textOf(words, main.transcript, words.length !== main.words.length), unexpected: unexpectedLanguage(main.words, languages), unclear: unclearParts(main.words, english?.words ?? null, terms) };
  }
  const english = await listen(ctx, audio, mime, audioRef, sttLanguageParams([], terms));
  const sure = english.words.length > 0 && meanConfidence(english.words) >= SURE_ENGLISH;
  if (sure && !hasUnsureWord(english.words)) return { ...english, unexpected: null, unclear: [] };
  const any = await listen(ctx, audio, mime, audioRef, [["language", "multi"]], "language check").catch(() => null);
  const unexpected = any && !sure ? unexpectedLanguage(any.words, []) : null;
  return any && unexpected ? { ...any, unexpected, unclear: [] } : { ...english, unexpected: null, unclear: unclearParts(english.words, any?.words ?? null, terms) };
}

/**
 * A second opinion on the same recording, from a different transcription mode. Used before an answer is held
 * against someone, because hums and groans can come back as confident swearing (DECISIONS.md #68). Null on failure.
 */
export async function listenAgain(ctx: Ctx, audio: ArrayBuffer, mime: string, audioRef: string, words: Word[], languages: string[]): Promise<Word[] | null> {
  const other = words.filter((w) => w.l);
  const language = other.length / Math.max(1, words.length) > 0.5 ? other[0].l! : languages.length ? "en" : "multi";
  return listen(ctx, audio, mime, audioRef, [["language", language]], "language check: second opinion").then((r) => r.words, () => null);
}

/** Text to speech (Deepgram Aura-2). Returns MP3 bytes. */
export async function speak(ctx: Ctx, text: string, voice: string = MODELS.tts): Promise<Buffer> {
  const t0 = Date.now();
  try {
    const res = await fetchWithTimeout(
      `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(voice)}&encoding=mp3`,
      {
        method: "POST",
        headers: { Authorization: `Token ${env("DEEPGRAM_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      },
      15000,
    );
    if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await logAiCall({ ...ctx, step: "speech", promptVersion: null, model: voice, input: text, output: `${buf.length} bytes of MP3 audio`, responseMs: Date.now() - t0, costUsd: ttsCost(text.length), error: null });
    return buf;
  } catch (e) {
    const msg = describeError(e);
    await logAiCall({ ...ctx, step: "speech", promptVersion: null, model: voice, input: text, output: null, responseMs: Date.now() - t0, costUsd: 0, error: msg });
    throw new AiError(msg, "speech");
  }
}

const WAV_RATE = 24000;
const WAV_HEADER = 44;
/** A header for 16-bit mono audio. Without a length (it's still being made), it holds the largest one. */
function wavHeader(bytes = 0xffffffff - WAV_HEADER): Buffer {
  const h = Buffer.alloc(WAV_HEADER);
  h.write("RIFF", 0);
  h.writeUInt32LE(bytes + 36, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(WAV_RATE, 24);
  h.writeUInt32LE(WAV_RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(bytes, 40);
  return h;
}

/**
 * Speech that can start playing while the rest is still being made (spec I4, DECISIONS.md #75). Resolves once
 * the first sound arrives; a failure before that throws, so the usual retry applies. `save` gets the finished
 * WAV, and runs even if the listener has left, so the question can be replayed later.
 */
export async function speakStream(ctx: Ctx, text: string, save: (wav: Buffer) => Promise<void>, voice: string = MODELS.tts): Promise<ReadableStream<Uint8Array>> {
  const t0 = Date.now();
  const log = (output: string | null, error: string | null) =>
    logAiCall({ ...ctx, step: "speech", promptVersion: null, model: voice, input: text, output, responseMs: Date.now() - t0, costUsd: error ? 0 : ttsCost(text.length), error });
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 20000);
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  let first: Uint8Array;
  try {
    const res = await fetch(`https://api.deepgram.com/v1/speak?model=${encodeURIComponent(voice)}&encoding=linear16&sample_rate=${WAV_RATE}&container=none`, {
      method: "POST",
      headers: { Authorization: `Token ${env("DEEPGRAM_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: abort.signal,
    });
    if (!res.ok || !res.body) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
    reader = res.body.getReader();
    const r = await reader.read();
    if (r.done || !r.value?.length) throw new Error("Deepgram sent no audio");
    first = r.value;
  } catch (e) {
    clearTimeout(timeout);
    const msg = describeError(e);
    await log(null, msg);
    throw new AiError(msg, "speech");
  }
  const firstMs = Date.now() - t0;
  const parts = [first];
  let gone = false;
  return new ReadableStream<Uint8Array>({
    start(out) {
      const send = (b: Uint8Array) => {
        if (!gone) out.enqueue(b);
      };
      send(wavHeader());
      send(first);
      void (async () => {
        try {
          for (;;) {
            const r = await reader.read();
            if (r.done) break;
            parts.push(r.value);
            send(r.value);
          }
          if (!gone) out.close();
        } catch (e) {
          if (!gone) out.error(e);
          await log(null, describeError(e));
          return;
        } finally {
          clearTimeout(timeout);
        }
        const pcm = Buffer.concat(parts);
        await log(`${(pcm.length / 2 / WAV_RATE).toFixed(1)} s of audio, first sound after ${firstMs} ms`, null);
        await save(Buffer.concat([wavHeader(pcm.length), pcm])).catch((e) => console.error("Failed to save speech", e));
      })();
    },
    cancel() {
      gone = true;
    },
  });
}

/** Short-lived (30 s) Deepgram token so the browser can stream the live transcript without seeing the API key (P3). */
export async function deepgramGrant(): Promise<string> {
  const res = await fetchWithTimeout(
    "https://api.deepgram.com/v1/auth/grant",
    { method: "POST", headers: { Authorization: `Token ${env("DEEPGRAM_API_KEY")}` } },
    8000,
  );
  if (!res.ok) throw new Error(`Deepgram grant ${res.status}`);
  const j = (await res.json()) as { access_token: string };
  return j.access_token;
}
