import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/lib/server/auth";
import { getTurns, loadOwnInterview, settleIfStale } from "@/lib/server/data";
import { publicTurn } from "@/lib/server/flow";
import { InterviewClient } from "./InterviewClient";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { gradedStructures } from "@/lib/structure";

export const metadata = { title: "Interview" };

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireViewer();
  const { id } = await params;
  const i = await loadOwnInterview(v, id).catch(() => null);
  if (!i) notFound();
  const settled = await settleIfStale(i);
  if (settled.status !== "in_progress") redirect(`/interviews/${id}`);
  const turns = await getTurns(id);
  const last = turns[turns.length - 1];
  return (
    <InterviewClient
      interviewId={id}
      numQuestions={i.numQuestions}
      targetRole={i.targetRole}
      languages={i.languages ?? []}
      structures={gradedStructures(i) ?? []}
      initialTurn={last ? publicTurn(last, i.plannedQuestions ?? []) : null}
      lastAnswered={!!last?.answerTranscript}
      settings={{ ...DEFAULT_SETTINGS, ...(v.settings ?? {}) }}
      typed={v.isGrader}
    />
  );
}
