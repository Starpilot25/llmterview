// Turns transcripts + analyzer output into the saved Report. Pure (no server imports) so the offline
// rerun script can use exactly the same logic (spec D2).
import { countFillers, fillerFlagged, lengthFlagged, lengthMax, likeIndexes, normalizeForQuote, perMinute, spokenQuote, startFlagged } from "./measures";
import { reportTextProblem } from "./safety";
import { otherLanguageShare } from "./languages";
import { countRepeats, repeatsWorthNoting } from "./speech";
import { composureNotes } from "./tone";
import { overallStructure, readGrade, type StructureGrade, type StructureId } from "./structure";
import type { ReportInputGroup } from "./prompts";
import type { Report, ReportAnswer, ReportFix, Turn, TurnMeasures } from "./types";

export function answeredTurns(turns: Turn[]) {
  return turns.filter((t) => (t.answerTranscript ?? "").trim().length > 0);
}

export function buildReportInput(plannedQuestions: string[], turns: Turn[], countHesitations = false, structures: StructureId[] | null = null): ReportInputGroup[] {
  const answered = answeredTurns(turns);
  const byMain = new Map<number, Turn[]>();
  for (const t of answered) {
    const arr = byMain.get(t.mainIndex) ?? [];
    arr.push(t);
    byMain.set(t.mainIndex, arr);
  }
  return [...byMain.keys()]
    .sort((a, b) => a - b)
    .map((mainIndex) => {
      const ts = byMain.get(mainIndex)!.sort((a, b) => a.order - b.order);
      const main = ts.find((t) => t.kind === "question");
      return {
        answerNumber: mainIndex + 1, // the question's own number, so skipped questions leave a gap
        question: main?.text ?? plannedQuestions[mainIndex] ?? "",
        ...(structures?.[mainIndex] ? { structure: structures[mainIndex] } : {}),
        turns: ts.map((t) => ({
          turnId: t.id,
          kind: t.kind,
          text: t.text,
          transcript: t.answerTranscript ?? "",
          answerLengthSec: t.answerLengthSec ?? null,
          timeToStartSec: t.timeToStartSec ?? null,
          fillerCountWithoutLike: countFillers(t.answerWords ?? [], 0, countHesitations).total,
          likes: likeIndexes(t.answerWords ?? []).map((at) => t.answerWords!.slice(Math.max(0, at - 4), at + 5).map((w, k) => (Math.max(0, at - 4) + k === at ? `*${w.w}*` : w.w)).join(" ")),
          ...(t.unclear?.length ? { unclear: t.unclear } : {}),
          ...(t.toneUnsure ? { misheard: true } : {}),
        })),
      };
    });
}

interface RawTurn {
  turnId: string;
  likeFillers?: number[]; // 1-based, from the numbered list in the prompt
  likeFillerCount?: number; // what prompts before v9 return instead
  typicalSec?: number | null;
  rambling?: boolean;
  ramblingQuote?: string | null;
  ramblingQuoteEnglish?: string | null;
  ramblingReason?: string | null;
}
interface RawAnswer {
  answerNumber: number;
  note: string;
  quote: string;
  quoteEnglish?: string | null;
  structure?: unknown;
  grade?: StructureGrade; // structure, once checked
  turns?: RawTurn[];
}
interface RawReport {
  answers: RawAnswer[];
  fixes: { answerNumber: number; text: string }[];
}

/**
 * Validates the analyzer's JSON. Throws (so the call is retried or the user sees Retry) rather than
 * saving a report that breaks the spec: every answer needs a note and a real quote; exactly 3 fixes.
 */
export function validateRawReport(groups: ReportInputGroup[]) {
  return (x: unknown): RawReport => {
    const r = x as RawReport;
    if (!r || !Array.isArray(r.answers) || !Array.isArray(r.fixes)) throw new Error("Report JSON missing fields");
    for (const g of groups) {
      const a = r.answers.find((y) => Number(y.answerNumber) === g.answerNumber);
      if (!a || typeof a.note !== "string" || !a.note.trim()) throw new Error(`No note for answer ${g.answerNumber}`);
      const noteWhy = reportTextProblem(a.note);
      if (noteWhy) throw new Error(`Note for answer ${g.answerNumber} failed the safety check (${noteWhy})`);
      const all = g.turns.map((t) => t.transcript).join(" ");
      const spoken = typeof a.quote === "string" ? spokenQuote(a.quote, all) : null;
      if (!spoken) throw new Error(`Quote for answer ${g.answerNumber} is not in the transcript`);
      a.quote = spoken;
      if (g.structure) a.grade = readGrade(g.structure, a.structure);
    }
    if (r.fixes.length < 3) throw new Error("Fewer than 3 fixes");
    for (const f of r.fixes.slice(0, 3)) {
      // With one answer there's only one place a fix can point; repair a wrong number instead of failing the report.
      if (groups.length === 1 && !groups.some((g) => g.answerNumber === Number(f.answerNumber))) f.answerNumber = groups[0].answerNumber;
      if (typeof f.text !== "string" || !f.text.trim()) throw new Error("Empty fix");
      const fixWhy = reportTextProblem(f.text, 400);
      if (fixWhy) throw new Error(`A fix failed the safety check (${fixWhy})`);
      if (!groups.some((g) => g.answerNumber === Number(f.answerNumber))) throw new Error("Fix points to an answer that doesn't exist");
    }
    return r;
  };
}

/** An estimate worth drawing: a sensible number of seconds, rounded so it doesn't look more exact than it is. */
function typical(sec: unknown): number | null {
  const n = Number(sec);
  return sec !== null && Number.isFinite(n) && n >= 5 && n <= 600 ? Math.round(n / 5) * 5 : null;
}

/** A translation worth showing: present, safe, and not just the quote again. */
function translation(english: unknown, quote: string | null): string | null {
  if (typeof english !== "string" || !quote || reportTextProblem(english)) return null;
  return normalizeForQuote(english) === normalizeForQuote(quote) ? null : english.trim();
}

export function assembleReport(
  interviewId: string,
  turns: Turn[],
  groups: ReportInputGroup[],
  raw: RawReport,
  meta: { promptVersion: string; model: string; repeatFeedback?: boolean; countHesitations?: boolean; flagShortFollowups?: boolean },
): Report {
  const byId = new Map(turns.map((t) => [t.id, t]));
  const answers: ReportAnswer[] = groups.map((g) => {
    const a = raw.answers.find((y) => Number(y.answerNumber) === g.answerNumber)!;
    const measures: TurnMeasures[] = g.turns.map((gt) => {
      const t = byId.get(gt.turnId)!;
      const rt = a.turns?.find((x) => x.turnId === gt.turnId);
      const likes = likeIndexes(t.answerWords ?? []);
      const likeAt = Array.isArray(rt?.likeFillers) ? likes.filter((_, k) => rt.likeFillers!.some((n) => Number(n) === k + 1)) : null;
      const like = likeAt ? likeAt.length : Math.max(0, Math.min(200, Math.round(Number(rt?.likeFillerCount ?? 0)) || 0));
      const { total, breakdown, hesitations } = countFillers(t.answerWords ?? [], like, meta.countHesitations);
      const pm = perMinute(total, t.answerLengthSec);
      let ramblingQuote = rt?.rambling ? (rt.ramblingQuote ?? null) : null;
      if (ramblingQuote) ramblingQuote = spokenQuote(ramblingQuote, gt.transcript);
      return {
        turnId: t.id,
        kind: t.kind,
        fillerCount: total,
        fillerPerMin: pm,
        fillerFlagged: fillerFlagged(pm),
        fillerBreakdown: breakdown,
        ...(Object.keys(hesitations).length ? { hesitations } : {}),
        ...(otherLanguageShare(t.answerWords ?? []) > 0.3 ? { otherLanguage: true } : {}),
        answerLengthSec: t.answerLengthSec ?? null,
        lengthFlagged: lengthFlagged(t.answerLengthSec, t.limitSec, t.kind === "question" || meta.flagShortFollowups !== false),
        lengthMaxSec: lengthMax(t.limitSec),
        rambling: Boolean(rt?.rambling),
        ramblingQuote,
        ...(translation(rt?.ramblingQuoteEnglish, ramblingQuote) ? { ramblingQuoteEnglish: translation(rt?.ramblingQuoteEnglish, ramblingQuote) } : {}),
        ramblingReason: rt?.rambling ? (rt.ramblingReason ?? null) : null,
        timeToStartSec: t.timeToStartSec ?? null,
        startFlagged: startFlagged(t.timeToStartSec),
        ...(likeAt ? { likeAt } : {}),
        typicalSec: typical(rt?.typicalSec),
      };
    });
    const quoteEnglish = translation(a.quoteEnglish, a.quote);
    return { mainIndex: byId.get(g.turns[0].turnId)!.mainIndex, question: g.question, note: a.note.trim(), quote: a.quote.trim(), ...(quoteEnglish ? { quoteEnglish } : {}), ...(g.structure && a.grade ? { structure: a.grade } : {}), turns: measures };
  });
  const fixes: ReportFix[] = raw.fixes.slice(0, 3).map((f) => ({ text: f.text.trim(), answerNumber: Number(f.answerNumber) }));
  const composure = composureNotes(
    groups.map((g) => {
      const ts = g.turns.map((gt) => byId.get(gt.turnId)!);
      return { answerNumber: g.answerNumber, tones: ts.map((t) => t.tone), loudSec: Math.max(0, ...ts.map((t) => (t.tone === "shouting" ? (t.loudness?.loudSec ?? 0) : 0))) };
    }),
  );
  const skipped = turns.filter((t) => t.skipped).map((t) => ({ questionNumber: t.mainIndex + 1, kind: t.kind, question: t.text }));
  const noises = turns.filter((t) => t.noiseTries).map((t) => ({ questionNumber: t.mainIndex + 1, kind: t.kind, times: t.noiseTries! }));
  const repeats = meta.repeatFeedback === false ? [] : groups.flatMap((g) => {
    const ts = g.turns.map((gt) => byId.get(gt.turnId)!);
    const each = ts.map((t) => countRepeats(t.answerWords ?? []));
    const count = each.reduce((s, r) => s + r.count, 0);
    const seconds = ts.reduce((s, t) => s + (t.answerLengthSec ?? 0), 0);
    return repeatsWorthNoting(count, seconds) ? [{ answerNumber: g.answerNumber, count, examples: each.flatMap((r) => r.examples).slice(0, 3) }] : [];
  });
  return { interviewId, createdAt: new Date().toISOString(), promptVersion: meta.promptVersion, model: meta.model, answers, fixes, ...(composure.length ? { composure } : {}), ...(skipped.length ? { skipped } : {}), ...(noises.length ? { noises } : {}), ...(repeats.length ? { repeats } : {}) };
}

export function reportSummary(report: Report) {
  const turns = report.answers.flatMap((a) => a.turns);
  const totalSec = turns.reduce((s, t) => s + (t.answerLengthSec ?? 0), 0);
  const totalFill = turns.reduce((s, t) => s + t.fillerCount, 0);
  return {
    fillerPerMin: perMinute(totalFill, totalSec),
    avgAnswerSec: turns.length ? Math.round(totalSec / turns.length) : null,
    answers: report.answers.length,
    structureScore: overallStructure(report.answers).score,
  };
}
