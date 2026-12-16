import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { col } from "./firebase";
import { addCost } from "./data";
import { env } from "./env";
import { anthropicCost, MODELS, sttCost, ttsCost } from "../pricing";
import type { AiStep, Word } from "../types";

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

/** Pre-recorded transcription with filler words kept and word timings (Deepgram Nova-3). */
export async function transcribe(
  ctx: Ctx,
  audio: ArrayBuffer,
  mime: string,
  audioRef: string,
): Promise<{ transcript: string; words: Word[]; durationSec: number | null }> {
  const t0 = Date.now();
  const params = new URLSearchParams({
    model: MODELS.stt,
    language: "en",
    filler_words: "true",
    smart_format: "true",
    punctuate: "true",
  });
  let out: string | null = null;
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
      results?: { channels?: { alternatives?: { transcript?: string; words?: { word: string; punctuated_word?: string; start: number; end: number; confidence?: number }[] }[] }[] };
    };
    durationSec = j.metadata?.duration ?? null;
    const alt = j.results?.channels?.[0]?.alternatives?.[0];
    const transcript = (alt?.transcript ?? "").trim();
    const words: Word[] = (alt?.words ?? []).map((w) => ({ w: w.punctuated_word ?? w.word, start: w.start, end: w.end, ...(typeof w.confidence === "number" ? { c: Math.round(w.confidence * 100) / 100 } : {}) }));
    out = transcript;
    await logAiCall({ ...ctx, step: "transcription", promptVersion: null, model: `${MODELS.stt} (pre-recorded)`, input: audioRef, output: transcript, responseMs: Date.now() - t0, costUsd: sttCost(durationSec ?? 0), error: null });
    return { transcript, words, durationSec };
  } catch (e) {
    const msg = describeError(e);
    await logAiCall({ ...ctx, step: "transcription", promptVersion: null, model: `${MODELS.stt} (pre-recorded)`, input: audioRef, output: out, responseMs: Date.now() - t0, costUsd: sttCost(durationSec ?? 0), error: msg });
    throw new AiError(msg, "transcription");
  }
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
