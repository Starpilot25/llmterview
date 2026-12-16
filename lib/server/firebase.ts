import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { env } from "./env";

let app: App | undefined;
let db: Firestore | undefined;

function getApp(): App {
  if (app) return app;
  app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: env("FIREBASE_PROJECT_ID"),
        clientEmail: env("FIREBASE_CLIENT_EMAIL"),
        privateKey: env("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
      }),
      storageBucket: env("FIREBASE_STORAGE_BUCKET"),
    });
  return app;
}

export function firestore(): Firestore {
  if (!db) {
    db = getFirestore(getApp());
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      /* settings already applied */
    }
  }
  return db;
}

export function bucket() {
  return getStorage(getApp()).bucket();
}

export const col = {
  accounts: () => firestore().collection("accounts"),
  interviews: () => firestore().collection("interviews"),
  turns: (interviewId: string) => firestore().collection("interviews").doc(interviewId).collection("turns"),
  reports: () => firestore().collection("reports"),
  ratings: () => firestore().collection("ratings"),
  aiCalls: () => firestore().collection("aiCalls"),
  config: () => firestore().collection("config"),
  evalRuns: () => firestore().collection("evalRuns"),
};
