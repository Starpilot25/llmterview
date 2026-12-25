import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { col } from "./firebase";
import { HttpError, type Viewer } from "./auth";
import type { AiCallLog, Interview, Rating, Report, Turn } from "../types";
import { DAILY_CAP } from "../types";
import { capResetAt, countsTowardToday } from "../time";

// An interview with no activity for this long is treated as abandoned (connection lost / tab closed).
// Clients send a heartbeat every 30 s, so 2 minutes means several were missed. (DECISIONS.md #10)
export const STALE_MS = 2 * 60 * 1000;

export async function getInterview(id: string): Promise<Interview | null> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  const snap = await col.interviews().doc(id).get();
  if (!snap.exists) return null;
  return { ...(snap.data() as Interview), id: snap.id };
}

/**
 * Loads an interview the viewer may see (spec P1). Owners can't see interviews they deleted;
 * Team/Instructor can see everything. Anything else is a 404 with no content.
 */
export async function loadVisibleInterview(viewer: Viewer, id: string): Promise<Interview> {
  const i = await getInterview(id);
  if (!i) throw new HttpError(404, "Interview not found.");
  if (viewer.isStaff) return settleIfStale(i);
  if (i.ownerUid !== viewer.uid || i.deletedByUser) throw new HttpError(404, "Interview not found.");
  return settleIfStale(i);
}

export async function loadOwnInterview(viewer: Viewer, id: string): Promise<Interview> {
  const i = await getInterview(id);
  if (!i || i.ownerUid !== viewer.uid || i.deletedByUser) throw new HttpError(404, "Interview not found.");
  return i;
}

export async function getTurns(interviewId: string): Promise<Turn[]> {
  const snap = await col.turns(interviewId).orderBy("order").get();
  return snap.docs.map((d) => ({ ...(d.data() as Turn), id: d.id }));
}

export async function getReport(interviewId: string): Promise<Report | null> {
  const snap = await col.reports().doc(interviewId).get();
  return snap.exists ? (snap.data() as Report) : null;
}

export async function getRating(interviewId: string): Promise<Rating | null> {
  const snap = await col.ratings().doc(interviewId).get();
  return snap.exists ? (snap.data() as Rating) : null;
}

export async function getAiCalls(interviewId: string): Promise<AiCallLog[]> {
  const snap = await col.aiCalls().where("interviewId", "==", interviewId).get();
  return snap.docs
    .map((d) => ({ ...(d.data() as AiCallLog), id: d.id }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Marks an abandoned in-progress interview as ended early (spec: connection lost or tab closed). */
export async function settleIfStale(i: Interview): Promise<Interview> {
  if (i.status !== "in_progress") return i;
  if (Date.now() - Date.parse(i.lastActivityAt) < STALE_MS) return i;
  const endedAt = i.lastActivityAt;
  await col.interviews().doc(i.id).update({ status: "ended_early", endedAt });
  return { ...i, status: "ended_early", endedAt };
}

export async function touch(interviewId: string, extra: Record<string, unknown> = {}) {
  await col
    .interviews()
    .doc(interviewId)
    .update({ lastActivityAt: new Date().toISOString(), ...extra });
}

export async function addCost(interviewId: string | null, usd: number) {
  if (!interviewId || !usd) return;
  await col
    .interviews()
    .doc(interviewId)
    .update({ aiCostUsd: FieldValue.increment(usd) })
    .catch(() => {});
}

export async function listOwnInterviews(uid: string): Promise<Interview[]> {
  const snap = await col.interviews().where("ownerUid", "==", uid).get();
  const all = snap.docs.map((d) => ({ ...(d.data() as Interview), id: d.id }));
  const settled = await Promise.all(all.map(settleIfStale));
  return settled.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Daily cap (spec A3). Failed interviews don't count unless the failure wasn't the AI's; ended-early and deleted ones do (DECISIONS.md #5, #11). */
export function capStatus(viewer: Viewer, interviews: Interview[], tz: string, now = new Date()) {
  // A failed interview counts only when no AI error was logged for it (DECISIONS.md #52).
  const counted = interviews.filter((i) => (i.status !== "failed" || i.countsTowardCap) && countsTowardToday(i, tz, now));
  const used = counted.length;
  const exempt = viewer.isStaff || viewer.isGrader; // the grader repeats tests, so it has no daily limit
  const left = exempt ? Infinity : Math.max(0, DAILY_CAP - used);
  return {
    exempt,
    used,
    left,
    cap: DAILY_CAP,
    resetsAt: capResetAt(counted, tz, now).toISOString(),
  };
}

export function newId() {
  return col.interviews().doc().id;
}
