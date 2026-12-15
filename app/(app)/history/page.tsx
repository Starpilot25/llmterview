import { requireViewer } from "@/lib/server/auth";
import { listOwnInterviews } from "@/lib/server/data";
import { HistoryClient } from "./HistoryClient";

export const metadata = { title: "History" };

// Spec H1: the user's own interviews, newest first. Deleted ones are hidden (H3).
export default async function HistoryPage() {
  const v = await requireViewer();
  const list = (await listOwnInterviews(v.uid)).filter((i) => !i.deletedByUser);
  return (
    <HistoryClient
      rows={list.map((i) => ({
        id: i.id,
        startedAt: i.startedAt,
        targetRole: i.targetRole,
        length: i.length,
        status: i.status,
        summary: i.summary,
      }))}
    />
  );
}
