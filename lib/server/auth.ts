import "server-only";
import { isGraderUid } from "../grader";
import { cache } from "react";
import { redirect } from "next/navigation";
import { col } from "./firebase";
import { readSessionUid } from "./session";
import type { Account, Role } from "../types";

export interface Viewer extends Account {
  role: Role;
  isStaff: boolean; // team or instructor
  isGrader: boolean; // the AI grader's test account: an ordinary user, no daily limit, types its answers
}

const splitEmails = (s: string | undefined | null) =>
  (s ?? "")
    .split(/[,\s;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/**
 * Team and Instructor lists (spec A6): read from Firestore config/access on every request, so they can be
 * edited in the Firebase console without changing code. TEAM_EMAILS / INSTRUCTOR_EMAILS env vars are a
 * starting list that is merged in.
 */
export const accessLists = cache(async () => {
  let team = splitEmails(process.env.TEAM_EMAILS);
  let instructor = splitEmails(process.env.INSTRUCTOR_EMAILS);
  try {
    const snap = await col.config().doc("access").get();
    const d = snap.data() as { team?: string[]; instructor?: string[] } | undefined;
    if (d?.team) team = team.concat(d.team.map((e) => e.toLowerCase()));
    if (d?.instructor) instructor = instructor.concat(d.instructor.map((e) => e.toLowerCase()));
  } catch {
    /* fall back to env lists */
  }
  return { team: new Set(team), instructor: new Set(instructor) };
});

export async function roleFor(email: string): Promise<Role> {
  const lists = await accessLists();
  const e = email.toLowerCase();
  if (lists.instructor.has(e)) return "instructor";
  if (lists.team.has(e)) return "team";
  return "user";
}

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const uid = await readSessionUid();
  if (!uid) return null;
  const snap = await col.accounts().doc(uid).get();
  if (!snap.exists) return null;
  const acct = snap.data() as Account;
  // The grader is always an ordinary user, whatever any list says.
  const grader = isGraderUid(uid);
  const role = grader ? "user" : await roleFor(acct.email);
  return { ...acct, uid, role, isStaff: role !== "user", isGrader: grader };
});

/** For pages: signed in AND notice accepted, or redirect. */
export async function requireViewer(opts: { allowUnaccepted?: boolean } = {}): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/");
  if (!v.noticeAcceptedAt && !opts.allowUnaccepted) redirect("/welcome");
  return v;
}

export async function requireStaff(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isStaff) redirect("/history");
  return v;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** For API routes. */
export async function apiViewer(opts: { staff?: boolean } = {}): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Please sign in again.", "signed_out");
  if (!v.noticeAcceptedAt) throw new HttpError(403, "Please accept the recording notice first.", "notice");
  if (opts.staff && !v.isStaff) throw new HttpError(404, "Not found.");
  return v;
}

export function jsonError(e: unknown) {
  if (e instanceof HttpError) {
    return Response.json({ error: e.message, code: e.code }, { status: e.status });
  }
  console.error(e);
  return Response.json(
    { error: "Something went wrong on our side. Please try again.", code: "server" },
    { status: 500 },
  );
}
