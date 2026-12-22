import { apiViewer, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import type { AiCallLog, Interview, Rating, Report, Turn } from "@/lib/types";

export const maxDuration = 60;

// Spec T2: every interview, without audio, as one file for offline evaluation (D2).
export async function GET(req: Request) {
  try {
    await apiViewer({ staff: true });
    const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "json";
    const [ivSnap, repSnap, ratSnap, aiSnap, acctSnap] = await Promise.all([
      col.interviews().get(),
      col.reports().get(),
      col.ratings().get(),
      col.aiCalls().get(),
      col.accounts().get(),
    ]);
    const reports = new Map(repSnap.docs.map((d) => [d.id, d.data() as Report]));
    const ratings = new Map(ratSnap.docs.map((d) => [d.id, d.data() as Rating]));
    const calls = new Map<string, AiCallLog[]>();
    for (const d of aiSnap.docs) {
      const c = d.data() as AiCallLog;
      if (!c.interviewId) continue;
      const arr = calls.get(c.interviewId) ?? [];
      arr.push(c);
      calls.set(c.interviewId, arr);
    }
    const interviews = ivSnap.docs
      .map((d) => ({ ...(d.data() as Interview), id: d.id }))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
      const rows = [
        ["interview_id", "user_email", "user_name", "started_at", "ended_at", "target_role", "length", "rule_followups", "rule_comments", "rule_end_on_empty", "rule_end_on_insults", "rule_count_hesitations", "rule_flag_short_followups", "status", "failure_reason", "deleted_by_user", "rating", "rating_comment", "followups_connected", "report_specific", "confusion", "ai_cost_usd", "structure_grading", "structure_score"].join(","),
        ...interviews.map((i) => {
          const r = ratings.get(i.id);
          return [i.id, i.ownerEmail, i.ownerName, i.startedAt, i.endedAt, i.targetRole, i.length, i.rules?.followups, i.rules?.comments, i.rules?.endOnEmpty, i.rules?.endOnInsults, i.rules?.countHesitations, i.rules?.flagShortFollowups, i.status, i.failureReason, i.deletedByUser, r?.score, r?.comment, r?.followupsConnected, r?.reportSpecific, r?.confusion, i.aiCostUsd?.toFixed(4), i.structureGrading ?? false, i.summary?.structureScore].map(esc).join(",");
        }),
      ];
      return new Response(rows.join("\n"), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="llmterview-interviews-${stamp}.csv"` },
      });
    }

    const turnsByInterview = await Promise.all(
      interviews.map(async (i) => {
        const s = await col.turns(i.id).orderBy("order").get();
        return s.docs.map((d) => {
          const t = { ...(d.data() as Turn), id: d.id };
          // No audio in the export (T2): drop storage paths
          const { answerAudioPath: _a, questionAudioPath: _q, ...rest } = t;
          return rest;
        });
      }),
    );
    const accounts = acctSnap.docs.map((d) => {
      const a = d.data();
      return { uid: d.id, email: a.email, name: a.name, firstSignInAt: a.firstSignInAt, noticeAcceptedAt: a.noticeAcceptedAt };
    });
    const out = {
      exportedAt: new Date().toISOString(),
      format: "llmterview-export-v1",
      accounts,
      interviews: interviews.map((i, k) => ({
        interview: i,
        turns: turnsByInterview[k],
        report: reports.get(i.id) ?? null,
        rating: ratings.get(i.id) ?? null,
        aiCalls: (calls.get(i.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      })),
    };
    return new Response(JSON.stringify(out, null, 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="llmterview-interviews-${stamp}.json"` },
    });
  } catch (e) {
    return jsonError(e);
  }
}
