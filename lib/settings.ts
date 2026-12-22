// User settings (Settings page). Saved on the account in Firestore, except the preferred microphone,
// which is a per-device ID and is kept in this browser only.
import type { Length } from "./types";

export interface UserSettings {
  defaultLength: Length;
  defaultRole: string;
  extraTimeButton: boolean; // "+2 minutes" on the 30-second warning (WCAG 2.2.1)
  cameraSelfView: boolean; // mirror of the camera on the Interview screen; never recorded or sent
  focusMode: boolean; // hide live transcript and timer by default
  repeatFeedback: boolean; // point out repeated sounds and words in the report (DECISIONS.md #69)
  structureGrading: boolean; // offer a structure hint for each question and grade the answers against it (DECISIONS.md #87)
}

export const DEFAULT_SETTINGS: UserSettings = {
  defaultLength: "short",
  defaultRole: "",
  extraTimeButton: false,
  cameraSelfView: false,
  focusMode: false,
  repeatFeedback: true,
  structureGrading: false,
};

export const EXTRA_TIME_SEC = 120;
export const MIC_PREF_KEY = "llmt-mic";

export function sanitizeSettings(x: unknown): UserSettings {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return {
    defaultLength: o.defaultLength === "standard" ? "standard" : "short",
    defaultRole: typeof o.defaultRole === "string" ? o.defaultRole.trim().replace(/\s+/g, " ").slice(0, 80) : "",
    extraTimeButton: o.extraTimeButton === true,
    cameraSelfView: o.cameraSelfView === true,
    focusMode: o.focusMode === true,
    repeatFeedback: o.repeatFeedback !== false,
    structureGrading: o.structureGrading === true,
  };
}
