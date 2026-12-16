import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/server/auth";
import { getAiCalls, getRating, getReport, getTurns, loadVisibleInterview } from "@/lib/server/data";
import { turnForViewer } from "@/lib/turnPrivacy";
import { sanitizeSettings } from "@/lib/settings";
import { InterviewDetail } from "./InterviewDetail";

export const metadata = { title: "Feedback report" };

// Report + transcript + audio (spec H2). Owners see their own; Team/Instructor see any, plus AI call logs (T1).
// Anyone else gets a plain 404 with no content (P1).
export default async function InterviewDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireViewer();
  const { id } = await params;
  const i = await loadVisibleInterview(v, id).catch(() => null);
  if (!i) notFound();
  const [turns, report, rating, aiCalls] = await Promise.all([
    getTurns(id),
    getReport(id),
    getRating(id),
    v.isStaff ? getAiCalls(id) : Promise.resolve(null),
  ]);
  const isOwner = i.ownerUid === v.uid;
  return (
    <InterviewDetail
      interview={i}
      turns={turns.map((t) => turnForViewer(t, v.isStaff))}
      // Someone who turned this feedback off shouldn't see it in older reports either
      report={report && isOwner && !sanitizeSettings(v.settings).repeatFeedback ? { ...report, repeats: undefined } : report}
      rating={rating}
      aiCalls={aiCalls}
      isOwner={isOwner}
      isStaff={v.isStaff}
    />
  );
}
