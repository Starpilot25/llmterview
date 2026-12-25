import "server-only";
import { TYPED_MAX_CHARS, typedWords } from "../grader";
import { detectInjection, dropScolding, followupProblem, nothingToBuildOn, questionProblem, repeatsQuestion, FALLBACK_FOLLOWUP } from "../safety";
import { col, bucket } from "./firebase";
import { claudeJson, listenAgain, logAiCall, transcribe } from "./ai";
import { HttpError } from "./auth";
import { getReport, getTurns, touch } from "./data";
import { type Exchange, followupPrompt, readFollowup, languagesPrompt, PROMPT_VERSIONS, questionsPrompt, rephrasePrompt, reportPrompt, termsPrompt, tonePrompt } from "../prompts";
import { cleanLanguages, cleanTerms, languageName, MAX_EXTRA_LANGUAGES, maxTerms, mergeTerms } from "../languages";
import { CONDUCT, decideToneResponse, describeLoudness, MAX_IN_A_ROW, MODEL_TONES, resolveTone, type EndReason, type Loudness, type ModelTone, type Tone } from "../tone";
import { MODELS, sttCost } from "../pricing";
import { timing } from "../measures";
import { doubtfulName, heardAgain, isNoiseOnly, sameSpeech } from "../speech";
import { sanitizeSettings } from "../settings";
import { askKind, type AskKind } from "../repeat";
import { assembleReport, buildReportInput, reportSummary, validateRawReport } from "../report";
import type { Interview, Report, Turn, Unclear, Word } from "../types";
import { ANSWER_MAX_SEC } from "../types";
import { allAnswered, followupRange, rulesOf } from "../rules";
import { EXTRA_TIME_SEC } from "../settings";
import { cleanRecommendation, gradedStructures, type Recommendation, type StructureId } from "../structure";

const turnId = (order: number) => `t${String(order).padStart(2, "0")}`;

export function publicTurn(t: Turn, plannedQuestions: string[]) {
  // A follow-up carries its main question so the screen can show what it follows up on.
  const parentText = t.kind === "followup" ? (plannedQuestions[t.mainIndex] ?? null) : null;
  return { id: t.id, order: t.order, kind: t.kind, mainIndex: t.mainIndex, text: t.text, parentText, followupNumber: t.followupNumber ?? null, toneNote: t.toneNote ?? null, simplerText: t.simplerText ?? null };
}

async function createTurn(i: Interview, order: number, kind: Turn["kind"], mainIndex: number, text: string, toneNote: string | null = null, followupNumber?: number): Promise<Turn> {
  const t: Turn = { id: turnId(order), order, kind, mainIndex, text, createdAt: new Date().toISOString(), ...(followupNumber ? { followupNumber } : {}), ...(toneNote ? { toneNote } : {}) };
  await col.turns(i.id).doc(t.id).set(t);
  await touch(i.id, { turnCount: order + 1 });
  return t;
}

/** Writes the main questions, with the recommended structure for each. Shared by live interviews and the evaluation suite. */
export async function planQuestions(ctx: AiCtx, targetRole: string | null, count: number, languages: string[] = []): Promise<{ questions: string[]; structures: Recommendation[]; terms: string[] }> {
  return claudeJson(ctx, {
    step: "question",
    promptVersion: PROMPT_VERSIONS.questions,
    model: MODELS.fast,
    ...questionsPrompt(targetRole, count, languages),
    maxTokens: 2000,
    timeoutMs: 20000,
    reasoning: { effort: "low", thinking: "off" },
    validate: (x) => {
      const q = (x as { questions?: unknown }).questions;
      const terms = cleanTerms((x as { terms?: unknown }).terms, maxTerms(languages));
      if (!Array.isArray(q) || q.length < count) throw new Error("Wrong number of questions");
      // A question given as plain text is still a question; it just comes without a pick.
      const items = q.slice(0, count).map((y) => (typeof y === "string" ? { question: y } : (y ?? {})) as { question?: unknown; structure?: unknown; why?: unknown });
      const questions = items.map(({ question }) => {
        if (typeof question !== "string" || !question.trim()) throw new Error("Wrong number of questions");
        const why = questionProblem(question);
        if (why) throw new Error(`A planned question failed the safety check (${why})`);
        return question.trim();
      });
      return { questions, structures: items.map((y) => cleanRecommendation(y.structure, y.why)), terms };
    },
  });
}

/** Plans the main questions and creates the first turn. Idempotent. */
export async function prepareInterview(i: Interview): Promise<Turn> {
  const existing = await getTurns(i.id);
  if (existing.length) return existing[existing.length - 1];
  let planned = i.plannedQuestions;
  if (!planned?.length) {
    const plan = await planQuestions({ interviewId: i.id, uid: i.ownerUid }, i.targetRole, i.numQuestions, i.languages);
    planned = plan.questions;
    await col.interviews().doc(i.id).update({ plannedQuestions: planned, structures: plan.structures, terms: plan.terms });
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
  | { kind: "empty"; noise?: boolean }
  | { kind: "ask"; ask: AskKind }
  | { kind: "language"; code: string; name: string; canAdd: boolean }
  | { kind: "next"; turn: ReturnType<typeof publicTurn> }
  | { kind: "done"; status: Interview["status"] };

/**
 * Saves an answer: audio to storage, transcript with word timings, measures. Then decides what comes next.
 * Safe to call again after a failure (the retry): finished steps are not repeated.
 */
export async function submitAnswer(
  i: Interview,
  tId: string,
  input: { audio: ArrayBuffer | null; mime: string; recordingSec: number; liveSec: number; autoSubmitted: boolean; endAfter: boolean; extensions: number; repeats?: number; loudness?: Loudness | null; typed?: { text: string; startSec: number } | null },
): Promise<SubmitResult> {
  const turns = await getTurns(i.id);
  const turn = turns.find((t) => t.id === tId);
  if (!turn) throw new HttpError(404, "Question not found.");
  const last = turns[turns.length - 1];
  const ctx = { interviewId: i.id, uid: i.ownerUid };
  const rules = rulesOf(i);

  // Nothing heard: ask again. The rules may end it after three times in a row (DECISIONS.md #57, #73).
  // Only sounds ("mmm", "ehh") count the same way, and are noted.
  const nothingHeard = async (noise = false): Promise<SubmitResult> => {
    if (input.endAfter) return { kind: "empty" };
    const emptyTries = (turn.emptyTries ?? 0) + 1;
    await col.turns(i.id).doc(turn.id).update({ emptyTries, ...(noise ? { noiseTries: (turn.noiseTries ?? 0) + 1 } : {}) });
    if (rules.endOnEmpty && emptyTries >= MAX_IN_A_ROW) return { kind: "done", status: await finish(i, "silence") };
    await touch(i.id);
    return { kind: "empty", ...(noise ? { noise } : {}) }; // spec: never move on with an empty answer
  };

  if (!turn.answerTranscript) {
    if (turn.skipped) {
      if (turn.id !== last.id) return { kind: "next", turn: publicTurn(last, i.plannedQuestions) };
      throw new HttpError(409, "This question was already skipped.", "stale_turn");
    }
    if (turn.id !== last.id) throw new HttpError(409, "This question was already answered.", "stale_turn");
    if (input.typed) {
      // The AI grader's typed answer (it has no microphone). Same checks and steps as speech, minus
      // the recording: timing is estimated at a normal speaking pace (DECISIONS.md, grader sign-in).
      const text = input.typed.text.replace(/\s+/g, " ").trim().slice(0, TYPED_MAX_CHARS);
      if (!text) return nothingHeard();
      const ask = askKind(text);
      if (ask) {
        if (input.endAfter) return { kind: "empty" };
        await col.turns(i.id).doc(turn.id).update({ emptyTries: 0 });
        await touch(i.id);
        return { kind: "ask", ask };
      }
      const words = typedWords(text, Math.max(0, Math.min(600, input.typed.startSec)));
      const spokenSec = words.length ? words[words.length - 1].end + 0.5 : 0;
      const { timeToStartSec, answerLengthSec } = timing(words, spokenSec);
      const update: Partial<Turn> = {
        answerTranscript: text,
        answerWords: words,
        unclear: null,
        answerAudioPath: null,
        answerAudioMime: null,
        typed: true,
        recordingSec: Math.round(spokenSec * 10) / 10,
        timeToStartSec,
        answerLengthSec,
        answeredAt: new Date().toISOString(),
        autoSubmitted: input.autoSubmitted,
        extensions: input.extensions,
        repeats: input.repeats ?? 0,
        injectionSignals: detectInjection(text),
        loudness: null,
        limitSec: ANSWER_MAX_SEC + input.extensions * EXTRA_TIME_SEC,
      };
      await col.turns(i.id).doc(turn.id).update(update);
      Object.assign(turn, update);
      await touch(i.id);
    } else {
    if (!input.audio || input.audio.byteLength < 200) return nothingHeard();
    const mime = input.mime || "audio/webm";
    const path = `audio/${i.id}/${turn.id}-answer.${extFor(mime)}`;
    const saved = bucket().file(path).save(Buffer.from(input.audio), { contentType: mime, resumable: false, metadata: { cacheControl: "private, max-age=0" } });
    saved.catch(() => {}); // awaited below
    if (input.liveSec > 0) {
      await logAiCall({ ...ctx, step: "transcription", promptVersion: null, model: `${MODELS.stt} (live streaming)`, input: `${Math.round(input.liveSec)} s of live audio for the on-screen transcript (${turn.id})`, output: null, responseMs: 0, costUsd: sttCost(input.liveSec, true, { multilingual: !!i.languages?.length, terms: !!i.terms?.length }), error: null });
    }
    // Saved while it's being transcribed, so the interviewer can reply sooner (spec I4)
    const [{ transcript, words, durationSec, unexpected, unclear }] = await Promise.all([transcribe(ctx, input.audio, mime, `gs://${path}`, { languages: i.languages, terms: i.terms }), saved]);
    if (!transcript.trim() || !words.length) return nothingHeard();
    if (isNoiseOnly(words)) return nothingHeard(true);
    // A whole answer in a language that isn't turned on: ask for English, with no warning and no tone check.
    // When the candidate is ending the interview there's no second try, so the answer is kept as it is.
    if (unexpected && !input.endAfter) {
      await col.turns(i.id).doc(turn.id).update({ emptyTries: 0 });
      await touch(i.id);
      return { kind: "language", code: unexpected, name: languageName(unexpected), canAdd: (i.languages?.length ?? 0) < MAX_EXTRA_LANGUAGES };
    }
    // The whole answer is a request ("What do you mean?", "Skip"), not an answer.
    const ask = askKind(transcript);
    if (ask) {
      if (input.endAfter) return { kind: "empty" };
      await col.turns(i.id).doc(turn.id).update({ emptyTries: 0 });
      await touch(i.id);
      return { kind: "ask", ask };
    }
    const recordingSec = durationSec && durationSec > 0 ? durationSec : input.recordingSec;
    const { timeToStartSec, answerLengthSec } = timing(words, recordingSec);
    const update: Partial<Turn> = {
      answerTranscript: transcript,
      answerWords: words,
      unclear,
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
  }

  // Tone of this answer, read while the follow-up is written (so it adds no wait). Never blocks the interview.
  const audio = input.audio;
  const again = audio ? () => listenAgain(ctx, audio, input.mime || "audio/webm", `gs://${turn.answerAudioPath}`, turn.answerWords ?? [], i.languages ?? []) : null;
  const toneP: Promise<Tone | "noise" | null> = turn.tone ? Promise.resolve(turn.tone) : classifyTone(ctx, i.id, turn, i.targetRole, again);
  // The "words" turned out to be sounds: take the answer back and ask again.
  const onlyNoise = async (): Promise<SubmitResult> => {
    await col.turns(i.id).doc(turn.id).update({ answerTranscript: null, answerWords: null, unclear: null, answeredAt: null, answerLengthSec: null, timeToStartSec: null, injectionSignals: null });
    return nothingHeard(true);
  };
  const earlierTones = turns.filter((t) => t.order < turn.order).map((t) => t.tone);
  const respond = async (tone: Tone | null) => {
    const d = decideToneResponse(tone, earlierTones, rules);
    if (d.kind === "end") return { end: true as const, why: d.why };
    return { end: false as const, note: d.kind === "line" ? d.line : null };
  };

  if (input.endAfter) {
    const tone = await toneP;
    if (tone === "noise") return onlyNoise();
    const r = await respond(tone);
    return { kind: "done", status: await finish(i, r.end ? r.why : "user") };
  }

  // Already moved on (retry after a later failure)?
  if (last.id !== turn.id) return { kind: "next", turn: publicTurn(last, i.plannedQuestions) };

  // What's next?
  const main = turns.find((t) => t.mainIndex === turn.mainIndex && t.kind === "question")!;
  const range = followupRange(rules.followups);
  const followupsSoFar = turns.filter((t) => t.mainIndex === turn.mainIndex && t.kind === "followup").length;
  const moreToCome = followupsSoFar < range.max || turn.mainIndex + 1 < i.numQuestions;
  const termsP = moreToCome ? updateTerms(ctx, i, main.text, turn.answerTranscript ?? "", i.plannedQuestions[turn.mainIndex + 1] ?? null) : Promise.resolve();
  if (followupsSoFar < range.max) {
    const talk = turns.filter((t) => t.mainIndex === turn.mainIndex).map((t) => ({ question: t.text, answer: t.answerTranscript ?? "", unclear: t.unclear }));
    const optional = followupsSoFar >= range.min;
    const [followup, tone] = await Promise.all([generateFollowup(ctx, i.targetRole, talk, optional).catch((e: Error) => e), toneP, termsP]);
    if (tone === "noise") return onlyNoise();
    const r = await respond(tone);
    if (r.end) return { kind: "done", status: await finish(i, r.why) }; // even if the follow-up failed
    if (followup instanceof Error) throw followup;
    // An insult or nonsense never leads to a second follow-up.
    if (followup && !(followupsSoFar && nothingToBuildOn(tone))) {
      const t = await createTurn(i, turn.order + 1, "followup", turn.mainIndex, dropScolding(followup, tone), r.note, followupsSoFar + 1);
      return { kind: "next", turn: publicTurn(t, i.plannedQuestions) };
    }
  }
  const nextMain = turn.mainIndex + 1;
  const [tone] = await Promise.all([toneP, termsP]);
  if (tone === "noise") return onlyNoise();
  const r = await respond(tone);
  if (r.end) return { kind: "done", status: await finish(i, r.why) }; // also after the last answer
  if (nextMain < i.numQuestions) {
    const t = await createTurn(i, turn.order + 1, "question", nextMain, i.plannedQuestions[nextMain], r.note);
    return { kind: "next", turn: publicTurn(t, i.plannedQuestions) };
  }
  return { kind: "done", status: await finish(i, "questions_done") };
}

/** Words the speech service should expect next (DECISIONS.md #66). Runs beside the follow-up, so it adds no wait, and never fails the interview. */
async function updateTerms(ctx: AiCtx, i: Interview, question: string, answer: string, nextQuestion: string | null): Promise<void> {
  const fresh = await expectedTerms(ctx, i.targetRole, question, answer, nextQuestion, i.languages ?? []);
  if (fresh.length) await col.interviews().doc(i.id).update({ terms: mergeTerms(fresh, i.terms ?? [], maxTerms(i.languages ?? [])) }).catch(() => {});
}

export async function expectedTerms(ctx: AiCtx, targetRole: string | null, question: string, answer: string, nextQuestion: string | null, languages: string[]): Promise<string[]> {
  try {
    return await claudeJson(ctx, {
      step: "terms",
      promptVersion: PROMPT_VERSIONS.terms,
      model: MODELS.fast,
      ...termsPrompt(targetRole, question, answer, nextQuestion, languages),
      maxTokens: 600,
      timeoutMs: 6000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => cleanTerms((x as { terms?: unknown }).terms, maxTerms(languages)),
    });
  } catch {
    return [];
  }
}

/** Languages to suggest for a role on Setup. Empty for most roles, and on any failure. */
export async function suggestLanguages(ctx: AiCtx, targetRole: string): Promise<string[]> {
  try {
    return await claudeJson(ctx, {
      step: "languages",
      promptVersion: PROMPT_VERSIONS.languages,
      model: MODELS.fast,
      ...languagesPrompt(targetRole),
      maxTokens: 300,
      timeoutMs: 6000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => cleanLanguages((x as { languages?: unknown }).languages),
    });
  } catch {
    return [];
  }
}

export type AskResult = { kind: "say"; turn: ReturnType<typeof publicTurn> } | Extract<SubmitResult, { kind: "next" } | { kind: "done" }>;

/**
 * The candidate asked something instead of answering (DECISIONS.md #58). "rephrase", "time" and "ai" get a short
 * reply and the answer starts again; "skip" moves to the next main question. Safe to call again.
 */
export async function answerAsk(i: Interview, tId: string, ask: Exclude<AskKind, "repeat">): Promise<AskResult> {
  const turns = await getTurns(i.id);
  const turn = turns.find((t) => t.id === tId);
  if (!turn) throw new HttpError(404, "Question not found.");
  const last = turns[turns.length - 1];
  if (turn.id !== last.id) {
    if (ask === "skip" && turn.skipped) return { kind: "next", turn: publicTurn(last, i.plannedQuestions) };
    throw new HttpError(409, "This question was already answered.", "stale_turn");
  }
  if (turn.answerTranscript) throw new HttpError(409, "This question was already answered.", "stale_turn");
  const ref = col.turns(i.id).doc(turn.id);

  if (ask === "skip") {
    await ref.update({ skipped: true, answeredAt: new Date().toISOString() });
    const nextMain = turn.mainIndex + 1;
    if (nextMain >= i.numQuestions) return { kind: "done", status: await finish(i, "questions_done") };
    const t = await createTurn(i, turn.order + 1, "question", nextMain, i.plannedQuestions[nextMain]);
    return { kind: "next", turn: publicTurn(t, i.plannedQuestions) };
  }

  const update: Partial<Turn> = { emptyTries: 0, asks: [...new Set([...(turn.asks ?? []), ask])] };
  if (ask === "rephrase" && !turn.simplerText) update.simplerText = await simplerQuestion({ interviewId: i.id, uid: i.ownerUid }, turn.text);
  await ref.update(update);
  await touch(i.id);
  return { kind: "say", turn: publicTurn({ ...turn, ...update }, i.plannedQuestions) };
}

/** The question in simpler words, checked like any question. Falls back to the original wording, never fails the interview. */
export async function simplerQuestion(ctx: AiCtx, question: string): Promise<string> {
  try {
    return await claudeJson(ctx, {
      step: "rephrase",
      promptVersion: PROMPT_VERSIONS.rephrase,
      model: MODELS.fast,
      ...rephrasePrompt(question),
      maxTokens: 600,
      timeoutMs: 9000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => {
        const q = (x as { question?: unknown }).question;
        const why = typeof q === "string" ? questionProblem(q) : "missing";
        if (why) throw new Error(`The simpler question failed the safety check (${why})`);
        return (q as string).trim().replace(/\s+/g, " ");
      },
    });
  } catch {
    return question;
  }
}

type AiCtx = { interviewId: string | null; uid: string | null };

/**
 * Writes the follow-up the interviewer will say. Shared by live interviews and the evaluation suite.
 * Everything the interviewer says is checked first. If a reply fails twice (for example the answer
 * steered the model off course), a neutral follow-up is used instead and the reason is logged.
 * With `optional`, null means the answer doesn't lead to one. A failure counts as that too, so it never stops the interview.
 */
export async function generateFollowup(ctx: AiCtx, targetRole: string | null, talk: Exchange[], optional = false): Promise<string | null> {
  const ask = (avoid: string | null = null) =>
    claudeJson<string | null>(ctx, {
      step: "follow-up",
      promptVersion: PROMPT_VERSIONS.followup,
      model: MODELS.fast,
      ...followupPrompt(targetRole, talk, optional, avoid),
      maxTokens: 1000,
      timeoutMs: 12000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => readFollowup(x, optional),
    });
  const unclear = talk.flatMap((x) => x.unclear ?? []);
  const check = (f: string) => followupProblem(f) ?? (doubtfulName(f, unclear) ? "uses a name that was probably misheard" : null) ?? (talk.some((x) => repeatsQuestion(f, x.question)) ? "repeats an earlier question" : null);
  if (optional) {
    let f = await ask().catch(() => null);
    const name = f && doubtfulName(f, unclear);
    if (name) f = await ask(name).catch(() => null);
    return f && !check(f) ? f : null;
  }
  let followup = (await ask())!;
  const problem = check(followup);
  if (problem) {
    followup = (await ask(doubtfulName(followup, unclear)))!;
    const second = check(followup);
    if (second) {
      await logAiCall({ ...ctx, step: "follow-up", promptVersion: PROMPT_VERSIONS.followup, model: "safety check", input: `Follow-up rejected twice (${problem}; ${second}). Used the standard follow-up instead.`, output: FALLBACK_FOLLOWUP, responseMs: 0, costUsd: 0, error: null });
      followup = FALLBACK_FOLLOWUP;
    }
  }
  return followup;
}

/** Runs the report model and turns its reply into a Report. Shared by live interviews and the evaluation suite. */
export async function generateReport(ctx: AiCtx, interviewId: string, targetRole: string | null, plannedQuestions: string[], turns: Turn[], opts: { repeatFeedback?: boolean; countHesitations?: boolean; flagShortFollowups?: boolean; structures?: StructureId[] | null } = {}): Promise<Report | null> {
  const { structures, ...meta } = opts;
  const groups = buildReportInput(plannedQuestions, turns, opts.countHesitations, structures);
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
  return assembleReport(interviewId, turns, groups, raw, { promptVersion: PROMPT_VERSIONS.report, model: MODELS.report, ...meta });
}

/** Reads one answer's tone and saves it on the turn. Returns null (and logs) on any failure: tone is never worth failing an interview over. */
export async function classifyTone(ctx: AiCtx, interviewId: string, t: Turn, targetRole: string | null, again: (() => Promise<Word[] | null>) | null): Promise<Tone | "noise" | null> {
  const r = await classifyToneText(ctx, t.text, t.answerTranscript ?? "", t.loudness ?? null, targetRole, t.answerWords, t.unclear);
  if (!r) return null;
  const conduct = CONDUCT.includes(r.tone as ModelTone);
  // Before an answer counts against someone, a second transcription has to agree (DECISIONS.md #68).
  if (again && (conduct || r.tone === "nonsense" || r.unsure)) {
    const second = await again();
    if (second && !sameSpeech(t.answerWords ?? [], second)) return "noise";
    if (conduct && (!second || !heardAgain(r.words, second))) Object.assign(r, { tone: "neutral", unsure: true });
    // Nonsense has to be nonsense both times: read the second transcription too (DECISIONS.md #81).
    if (second && r.tone === "nonsense") {
      const reread = await classifyToneText(ctx, t.text, second.map((w) => w.w).join(" "), t.loudness ?? null, targetRole, second);
      if (reread && reread.tone !== "nonsense") {
        const counts = CONDUCT.includes(reread.tone as ModelTone); // heard only once, so it can't count
        Object.assign(r, { tone: counts ? "neutral" : reread.tone, evidence: reread.evidence, unsure: counts || reread.unsure });
      }
    }
  }
  await col.turns(interviewId).doc(t.id).update({ tone: r.tone, toneEvidence: r.evidence, ...(r.unsure ? { toneUnsure: true } : {}) }).catch(() => {});
  t.tone = r.tone;
  return r.tone;
}

/** The classifier itself (also used by the evaluation suite). */
export async function classifyToneText(ctx: AiCtx, question: string, answer: string, loudness: Loudness | null, targetRole: string | null = null, heard: Word[] | null = null, unclear: Unclear[] | null = null): Promise<{ tone: Tone; evidence: string | null; unsure: boolean; words: string[] } | null> {
  if (!answer.trim()) return null;
  try {
    const p = tonePrompt(question, answer, describeLoudness(loudness), targetRole, unclear);
    const r = await claudeJson(ctx, {
      step: "tone",
      promptVersion: PROMPT_VERSIONS.tone,
      model: MODELS.fast,
      ...p,
      maxTokens: 600,
      timeoutMs: 9000,
      reasoning: { effort: "low", thinking: "off" },
      validate: (x) => {
        const o = x as { tone?: unknown; evidence?: unknown; words?: unknown; involuntary?: unknown };
        if (!MODEL_TONES.includes(o.tone as ModelTone)) throw new Error("Unknown tone");
        return { tone: o.tone as ModelTone, evidence: typeof o.evidence === "string" ? o.evidence.slice(0, 200) : null, words: Array.isArray(o.words) ? o.words.filter((w): w is string => typeof w === "string").slice(0, 20) : [], involuntary: o.involuntary === true };
      },
    });
    return { ...resolveTone(r, loudness, heard), evidence: r.evidence, words: r.words };
  } catch {
    return null;
  }
}

/** Ends an interview. Completed only if every question, and every follow-up asked, was answered. */
export async function finish(i: Interview, why: "questions_done" | "user" | "abandoned" | EndReason, extra: Partial<Interview> = {}): Promise<Interview["status"]> {
  const fresh = (await col.interviews().doc(i.id).get()).data() as Interview;
  if (fresh.status !== "in_progress") return fresh.status;
  let status: Interview["status"] = "ended_early";
  const byInterviewer = why !== "questions_done" && why !== "user" && why !== "abandoned";
  const turns = byInterviewer ? [] : await getTurns(i.id);
  if (why === "questions_done") {
    if (turns.some((t) => t.answerTranscript)) status = "completed"; // every question skipped isn't a completed interview
  } else if (!byInterviewer) {
    if (allAnswered(turns, i.numQuestions, rulesOf(i))) status = "completed";
  }
  const now = new Date().toISOString();
  await col.interviews().doc(i.id).update({ status, endedAt: now, lastActivityAt: now, ...(status === "ended_early" ? extra : {}), ...(byInterviewer ? { endReason: why } : {}), ...(why === "conduct" || why === "threat" ? { endedForConduct: true } : {}) });
  return status;
}

export async function failInterview(i: Interview, reason: string) {
  const fresh = (await col.interviews().doc(i.id).get()).data() as Interview;
  if (fresh.status !== "in_progress") return fresh.status;
  const now = new Date().toISOString();
  await col
    .interviews()
    .doc(i.id)
    .update({ status: "failed", failureReason: reason.slice(0, 200), endedAt: now, lastActivityAt: now });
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
  // No scored feedback for someone who said they may hurt themselves (DECISIONS.md #56).
  const groups = i.endReason === "support" ? [] : buildReportInput(i.plannedQuestions, turns);
  if (!groups.length) {
    await col.interviews().doc(i.id).update({ reportStatus: "none" });
    return { kind: "no_answers" };
  }
  await col.interviews().doc(i.id).update({ reportStatus: "pending", reportError: null });
  const owner = (await col.accounts().doc(i.ownerUid).get()).data();
  const { repeatFeedback } = sanitizeSettings(owner?.settings);
  try {
    const report = (await generateReport({ interviewId: i.id, uid: i.ownerUid }, i.id, i.targetRole, i.plannedQuestions, turns, { ...rulesOf(i), repeatFeedback, structures: gradedStructures(i) }))!;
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
