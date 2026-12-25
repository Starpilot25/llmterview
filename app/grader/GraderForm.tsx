"use client";
import { useState } from "react";
import { TextField } from "@/components/TextField";
import { Banner, api } from "@/components/ui";

export function GraderForm() {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await api<{ next: string }>("/api/auth/grader", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (r.ok) {
      window.location.assign(r.data.next);
      return;
    }
    setBusy(false);
    setErr(r.error);
  }

  return (
    <form className="stack" onSubmit={signIn}>
      <TextField id="class-key" label="Class key" value={key} onChange={setKey} autoComplete="off" maxLength={200} />
      {err ? <Banner kind="error">{err}</Banner> : null}
      <div className="row">
        <button type="submit" className="btn btn-filled" disabled={busy || !key.trim()}>
          {busy ? <span className="spinner" /> : null}
          Sign in
        </button>
      </div>
    </form>
  );
}
