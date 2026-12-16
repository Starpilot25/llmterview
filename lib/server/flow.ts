import "server-only";
import { detectInjection, followupProblem, questionProblem, repeatsQuestion, FALLBACK_FOLLOWUP } from "../safety";
import { col, bucket } from "./firebase";
import { claudeJson, logAiCall, transcribe } from "./ai";
import { HttpError } from "./auth";
import { getReport, getTurns, touch } from "./data";
import { followupPrompt, PROMPT_VERSIONS, questionsPrompt, reportPrompt, tonePrompt } from "../prompts";
import { combineTone, decideToneResponse, describeLoudness, MODEL_TONES, type Loudness, type ModelTone, type Tone } from "../tone";
import { MODELS, sttCost } from "../pricing";
import { timing } from "../measures";
import { assembleReport, buildReportInput, reportSummary, validateRawReport } from "../report";
import type { Interview, Report, Turn } from "../types";
import { ANSWER_MAX_SEC, FOLLOWUPS_PER_QUESTION } from "../types";
import { EXTRA_TIME_SEC } from "../settings";

const turnId = (order: number) => `t${String(order).padStart(2, "0")}`;

export function publicTurn(t: Turn, plannedQuestions: string[]) {
  // A follow-up carries its main question so the screen can show what it follows up on.
  const parentText = t.kind === "followup" ? (plannedQuestions[t.mainIndex] ?? null) : null;
  return { id: t.id, order: t.order, kind: t.kind, mainIndex: t.mainIndex, text: t.text, parentText, toneNote: t.toneNote ?? null };
}

async function createTurn(i: Interview, order: number, kind: Turn["kind"], mainIndex: number, text: string, toneNote: string | null = null): Promise<Turn> {
  const t: Turn = { id: turnId(order), order, kind, mainIndex, text, createdAt: new Date().toISOString(), ...(toneNote ? { toneNote } : {}) };
  await col.turns(i.id).doc(t.id).set(t);
  await touch(i.id, { turnCount: order + 1 });
  return t;
}

/** Plans the main questions and creates the first turn. Idempotent. */
export async function prepareInterview(i: Interview): Promise<Turn> {
  const existing = await getTurns(i.id);
  if (existing.length) return existing[existing.length - 1];
  let planned = i.plannedQuestions;
  if (!planned?.length) {
    const p = questionsPrompt(i.targetRole, i.numQuestions);
    planned = await claudeJson(
      { interviewId: i.id, uid: i.ownerUid },
      {
        step: "question",
        promptVersion: PROMPT_VERSIONS.questions,
        model: MODELS.fast,
        ...p,
        maxTokens: 1500,
        timeoutMs: 20000,
        reasoning: { effort: "low", thinking: "off" },
        validate: (x) => {
          const q = (x as { questions?: unknown }).questions;
          if (!Array.isArray(q) || q.length < i.numQuestions || q.some((s) => typeof s !== "string" || !s.trim())) {
            throw new Error("Wrong number of questions");
          }
          for (const s of (q as string[]).slice(0, i.numQuestions)) {
            const why = questionProblem(s);
            if (why) throw new Error(`A planned question failed the safety check (${why})`);
          }
          return (q as string[]).slice(0, i.numQuestions).map((s) => s.trim());
        },
      },
    );
    await col.interviews().doc(i.id).update({ plannedQuestions: planned });
  }
  return createTurn({ ...i, plannedQuestions: planned }, 0, "question", 0, planned[0]);
}

function extFor(mime: string) {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  return "bin";
}

export type SubmitResult =
  | { kind: "empty" }
  | { kind: "next"; turn: ReturnType<typeof publicTurn> }
  | { kind: "done"; status: Interview["status"] };

/**
 * Saves an answer: audio to storage, transcript with word timings, measures. Then decides what comes next.
 * Safe to call again after a failure (the retry): finished steps are not repeated.
 */
export async function submitAnswer(
  i: Interview,
  tId: string,
  input: { audio: ArrayBuffer | null; mime: string; recordingSec: number; liveSec: number; autoSubmitted: boolean; endAfter: boolean; extensions: number; repeats?: number; loudness?: Loudness | null },
): Promise<SubmitResult> {
  const turns = await getTurns(i.id);
  const turn = turns.find((t) => t.id === tId);
  if (!turn) throw new HttpError(404, "Question not found.");
  const last = turns[turns.length - 1];
  const ctx = { interviewId: i.id, uid: i.ownerUid };

  if (!turn.answerTranscript) {
    if (turn.id !== last.id) throw new HttpError(409, "This question was already answered.", "stale_turn");
    if (!input.audio || input.audio.byteLength < 200) return { kind: "empty" };
    const mime = input.mime || "audio/webm";
    const path = `audio/${i.id}/${turn.id}-answer.${extFor(mime)}`;
    await bucket().file(path).save(Buffer.from(input.audio), { contentType: mime, resumable: false, metadata: { cacheControl: "private, max-age=0" } });
    if (input.liveSec > 0) {
      await logAiCall({ ...ctx, step: "transcription", promptVersion: null, model: `${MODELS.stt} (live streaming)`, input: `${Math.round(input.liveSec)} s of live audio for the on-screen transcript (${turn.id})`, output: null, responseMs: 0, costUsd: sttCost(input.liveSec, true), error: null });
    }
    const { transcript, words, durationSec } = await transcribe(ctx, input.audio, mime, `gs://${path}`);
    if (!transcript.trim() || !words.length) {
      await touch(i.id);
      return { kind: "empty" }; // spec: never move on with an empty answer
    }
    const recordingSec = durationSec && durationSec > 0 ? durationSec : input.recordingSec;
    const { timeToStartSec, answerLengthSec } = timing(words, recordingSec);
    const update: Partial<Turn> = {
      answerTranscript: transcript,
      answerWords: words,
      answerAudioPath: path,
      answerAudioMime: mime,
      recordingSec: Math.round(recordingSec * 10) / 10,
      timeToStartSec,
      answerLengthSec,
      answeredAt: new Date().toISOString(),
      autoSubmitted: input.autoSubmitted,
      extensions: input.extensions,
      repeats: input.repeats ?? 0,
      injectionSignals: detectInjection(transcript),
      loudness: input.loudness ?? null,
      limitSec: ANSWER_MAX_SEC + input.extensions * EXTRA_TIME_SEC,
    };
    await col.turns(i.id).doc(turn.id).update(update);
    Object.assign(turn, update);
    await touch(i.id);
  }

  // Tone of this answer, read while the follow-up is written (so it adds no wait). Never blocks the interview.
  const toneP: Promise<Tone | null> = turn.tone ? Promise.resolve(turn.tone) : classifyTone(ctx, i.id, turn);
  const earlierTones = turns.filter((t) => t.order < turn.order).map((t) => t.tone);
  const respond = async (tone: Tone | null) => {
    const d = decideToneResponse(tone, earlierTones);
    if (d.kind === "end") return { end: true as const };
    return { end: false as const, note: d.kind === "line" ? d.line : null };
  };

  if (input.endAfter) {
    await toneP;
    return { kind: "done", status: await finish(i, "user") };
  }

  // Already moved on (retry after a later failure)?
  if (last.id !== turn.id) return { kind: "next", turn: publicTurn(last, i.plannedQuestions) };

  // What's next?
  const followupsSoFar = turns.filter((t) => t.mainIndex === turn.mainIndex && t.kind === "followup").length;
  if (followupsSoFar < FOLLOWUPS_PER_QUESTION) {
    const main = turns.find((t) => t.mainIndex === turn.mainIndex && t.kind === "question")!;
    const answerSoFar = turns
      .filter((t) => t.mainIndex === turn.mainIndex)
      .map((t) => t.answerTranscript ?? "")
      .join("\n");
    const [followup, tone] = await Promise.all([generateFollowup(ctx, i.targetRole, main.text, answerSoFar), toneP]);
    const r = await respond(tone);
    if (r.end) return { kind: "done", status: await finish(i, "conduct") };
    const t = await createTurn(i, turn.order + 1, "followup", turn.mainIndex, followup, r.note);
    return { kind: "next", turn: publicTurn(t, i.plannedQuestions) };
  }
  const nextMain = turn.mainIndex + 1;
  const tone = await toneP;
  if (nextMain < i.numQuestions) {
    const r = await respond(tone);
    if (r.end) return { kind: "done", status: await finish(i, "conduct") };
    const t = await createTurn(i, turn.order + 1, "question", nextMain, i.plannedQuestions[nextMain], r.note);
    return { kind: "next", turn: publicTurn(t, i.plannedQuestions) };
  }
  return { kind: "done", status: await finish(i, "questions_done") };
}

type AiCtx = { interviewId: string | null; uid: string | null };

/**
 * Writes the follow-up the interviewer will say. Shared by live interviews and the evaluation suite.
 * Everything the interviewer says is checked first. If a reply fails twice (for example the answer
 * steered the model off course), a neutral follow-up is used instead and the reason is logged.
 */
export async function generateFollowup(ctx: AiCtx, targetRole: string | null, mainQuestion: string, answerSoFar: string): Promise<string> {
  const p = followupPrompt(targetRole, mainQuestion, answerSoFar);
  const ask = () =>
    claudeJson(ctx, {
      step: "follow-up",
      promptVersion: PROMPT_VERSIONS.followup,
      model: MODELS.fast,
      ...p,
      maxTokens: 1000,
      timeoutMs: 12000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => {
        const f = (x as { followup?: unknown }).followup;
        if (typeof f !== "string" || f.trim().length < 5) throw new Error("No follow-up");
        return f.trim().replace(/\s+/g, " ");
      },
    });
  const check = (f: string) => followupProblem(f) ?? (repeatsQuestion(f, mainQuestion) ? "repeats the main question" : null);
  let followup = await ask();
  const problem = check(followup);
  if (problem) {
    followup = await ask();
    const second = check(followup);
    if (second) {
      await logAiCall({ ...ctx, step: "follow-up", promptVersion: PROMPT_VERSIONS.followup, model: "safety check", input: `Follow-up rejected twice (${problem}; ${second}). Used the standard follow-up instead.`, output: FALLBACK_FOLLOWUP, responseMs: 0, costUsd: 0, error: null });
      followup = FALLBACK_FOLLOWUP;
    }
  }
  return followup;
}

/** Runs the report model and turns its reply into a Report. Shared by live interviews and the evaluation suite. */
export async function generateReport(ctx: AiCtx, interviewId: string, targetRole: string | null, plannedQuestions: string[], turns: Turn[]): Promise<Report | null> {
  const groups = buildReportInput(plannedQuestions, turns);
  if (!groups.length) return null;
  const p = reportPrompt(targetRole, groups);
  const raw = await claudeJson(ctx, {
    step: "report",
    promptVersion: PROMPT_VERSIONS.report,
    model: MODELS.report,
    ...p,
    maxTokens: 16000,
    timeoutMs: 55000,
    reasoning: { effort: "medium", thinking: "adaptive" },
    validate: validateRawReport(groups),
  });
  return assembleReport(interviewId, turns, groups, raw, { promptVersion: PROMPT_VERSIONS.report, model: MODELS.report });
}

/** Reads one answer's tone and saves it on the turn. Returns null (and logs) on any failure: tone is never worth failing an interview over. */
export async function classifyTone(ctx: AiCtx, interviewId: string, t: Turn): Promise<Tone | null> {
  const r = await classifyToneText(ctx, t.text, t.answerTranscript ?? "", t.loudness ?? null);
  if (!r) return null;
  await col.turns(interviewId).doc(t.id).update({ tone: r.tone, toneEvidence: r.evidence }).catch(() => {});
  t.tone = r.tone;
  return r.tone;
}

/** The classifier itself (also used by the evaluation suite). */
export async function classifyToneText(ctx: AiCtx, question: string, answer: string, loudness: Loudness | null): Promise<{ tone: Tone; evidence: string | null } | null> {
  if (!answer.trim()) return null;
  try {
    const p = tonePrompt(question, answer, describeLoudness(loudness));
    const r = await claudeJson(ctx, {
      step: "tone",
      promptVersion: PROMPT_VERSIONS.tone,
      model: MODELS.fast,
      ...p,
      maxTokens: 600,
      timeoutMs: 9000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => {
        const o = x as { tone?: unknown; evidence?: unknown };
        if (!MODEL_TONES.includes(o.tone as ModelTone)) throw new Error("Unknown tone");
        return { tone: o.tone as ModelTone, evidence: typeof o.evidence === "string" ? o.evidence.slice(0, 200) : null };
      },
    });
    return { tone: combineTone(r.tone, loudness), evidence: r.evidence };
  } catch {
    return null;
  }
}

/** Ends an interview. Completed only if every planned question and follow-up was answered. */
export async function finish(i: Interview, why: "questions_done" | "user" | "abandoned" | "conduct"): Promise<Interview["status"]> {
  const fresh = (await col.interviews().doc(i.id).get()).data() as Interview;
  if (fresh.status !== "in_progress") return fresh.status;
  let status: Interview["status"] = "ended_early";
  if (why === "questions_done") status = "completed";
  else {
    const turns = await getTurns(i.id);
    const answered = turns.filter((t) => t.answerTranscript).length;
    if (answered >= i.numQuestions * (1 + FOLLOWUPS_PER_QUESTION)) status = "completed";
  }
  const now = new Date().toISOString();
  if (why === "conduct") status = "ended_early";
  await col.interviews().doc(i.id).update({ status, endedAt: now, lastActivityAt: now, ...(why === "conduct" ? { endedForConduct: true } : {}) });
  return status;
}

export async function failInterview(i: Interview, reason: string, opts: { refund: boolean } = { refund: true }) {
  const fresh = (await col.interviews().doc(i.id).get()).data() as Interview;
  if (fresh.status !== "in_progress") return fresh.status;
  const now = new Date().toISOString();
  await col
    .interviews()
    .doc(i.id)
    .update({ status: "failed", failureReason: reason.slice(0, 200), endedAt: now, lastActivityAt: now, ...(opts.refund ? {} : { countsTowardCap: true }) });
  return "failed" as const;
}

export type ReportResult = { kind: "ready"; report: Report } | { kind: "no_answers" };

/** Generates (or returns) the feedback report. Throws AiError on failure; the page then offers Retry. */
export async function ensureReport(i: Interview): Promise<ReportResult> {
  const existing = await getReport(i.id);
  if (existing) return { kind: "ready", report: existing };
  if (i.status === "in_progress") throw new HttpError(409, "The interview is still in progress.", "in_progress");
  if (i.status === "failed") throw new HttpError(409, "This interview failed, so it has no report.", "failed");
  const turns = await getTurns(i.id);
  const groups = buildReportInput(i.plannedQuestions, turns);
  if (!groups.length) {
    await col.interviews().doc(i.id).update({ reportStatus: "none" });
    return { kind: "no_answers" };
  }
  await col.interviews().doc(i.id).update({ reportStatus: "pending", reportError: null });
  try {
    const report = (await generateReport({ interviewId: i.id, uid: i.ownerUid }, i.id, i.targetRole, i.plannedQuestions, turns))!;
    await col.reports().doc(i.id).set(report);
    await col.interviews().doc(i.id).update({ reportStatus: "ready", reportError: null, summary: reportSummary(report) });
    return { kind: "ready", report };
  } catch (e) {
    await col
      .interviews()
      .doc(i.id)
      .update({ reportStatus: "error", reportError: e instanceof Error ? e.message.slice(0, 200) : "error" });
    throw e;
  }
}
