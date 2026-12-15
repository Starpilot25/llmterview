"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

/** fetch wrapper that always yields a readable message on failure */
export async function api<T = unknown>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; code?: string; data?: unknown }> {
  try {
    const res = await fetch(url, init);
    const isJson = res.headers.get("content-type")?.includes("application/json");
    const data = isJson ? await res.json() : null;
    if (!res.ok) {
      if (res.status === 401) {
        window.location.href = "/?error=session";
      }
      return { ok: false, status: res.status, error: data?.error ?? `Request failed (${res.status}).`, code: data?.code, data };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: "You seem to be offline. Check your connection and try again.", code: "network" };
  }
}

export function LocalDate({ iso, withTime = false, withYear = false }: { iso: string | null | undefined; withTime?: boolean; withYear?: boolean }) {
  const [text, setText] = useState<string>("");
  useEffect(() => {
    if (!iso) return;
    const d = new Date(iso);
    const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
    if (withYear || d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    if (withTime) Object.assign(opts, { hour: "numeric", minute: "2-digit" });
    setText(d.toLocaleString(undefined, opts));
  }, [iso, withTime, withYear]);
  if (!iso) return <span>—</span>;
  return <time dateTime={iso} suppressHydrationWarning>{text || " "}</time>;
}

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!props.open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && props.onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [props]);
  if (!props.open) return null;
  return (
    <div className="scrim" onClick={props.onCancel}>
      <div className="dialog glass" role="dialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="dlg-title">{props.title}</h2>
        <div className="muted">{props.children}</div>
        <div className="actions">
          <button className="btn btn-text" onClick={props.onCancel} disabled={props.busy}>
            Cancel
          </button>
          <button className={`btn ${props.danger ? "btn-danger" : "btn-filled"}`} onClick={props.onConfirm} disabled={props.busy} autoFocus>
            {props.busy ? <span className="spinner" /> : null}
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Snackbar({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <div className="snackbar" role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function Banner({ kind, children }: { kind: "error" | "warn" | "info" | "ok"; children: ReactNode }) {
  const icon = kind === "error" ? "error" : kind === "warn" ? "warning" : kind === "ok" ? "check" : "info";
  return (
    <div className={`banner ${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}
