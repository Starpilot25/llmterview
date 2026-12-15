"use client";
import { useState } from "react";
import { api, Banner } from "@/components/ui";

export function NoticeActions() {
  const [busy, setBusy] = useState<"accept" | "out" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack-sm">
      {err ? <Banner kind="error">{err}</Banner> : null}
      <div className="row">
        <button
          className="btn btn-filled btn-lg"
          disabled={busy !== null}
          onClick={async () => {
            setBusy("accept");
            setErr(null);
            const r = await api("/api/notice", { method: "POST" });
            if (r.ok) window.location.href = "/setup";
            else {
              setErr(r.error);
              setBusy(null);
            }
          }}
        >
          {busy === "accept" ? <span className="spinner" /> : null}I accept
        </button>
        <button
          className="btn btn-text"
          disabled={busy !== null}
          onClick={async () => {
            setBusy("out");
            await api("/api/auth/signout", { method: "POST" });
            window.location.href = "/";
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
