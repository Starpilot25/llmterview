import { requireStaff } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { settleIfStale } from "@/lib/server/data";
import { TeamView } from "@/components/TeamView";
import type { Interview, Rating } from "@/lib/types";

export const metadata = { title: "Team view" };

// Spec T1, T3: every interview (including failed and deleted), with the numbers the team improves against.
export default async function TeamPage() {
  await requireStaff();
  const [ivSnap, ratSnap] = await Promise.all([col.interviews().get(), col.ratings().get()]);
  const ratings = new Map(ratSnap.docs.map((d) => [d.id, d.data() as Rating]));
  const interviews = (
    await Promise.all(ivSnap.docs.map((d) => settleIfStale({ ...(d.data() as Interview), id: d.id })))
  ).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return <TeamView interviews={interviews} ratings={ratings} />;
}
