"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { api, Banner, ConfirmDialog, LocalDate, Snackbar } from "@/components/ui";
import type { SavedRules } from "@/lib/server/rules";
import { changedRules, departures, FOLLOWUP_NAMES, FOLLOWUP_RULES, RULE_KEYS, RULE_NAMES, ruleValue, SPEC_RULES, type InterviewRules } from "@/lib/rules";

const SWITCHES: { key: Exclude<keyof InterviewRules, "followups">; icon: IconName; text: ReactNode }[] = [
  { key: "comments", icon: "volume", text: <>The interviewer responds to tone before its next question, such as &ldquo;Please calm down&rdquo; or &ldquo;I didn&apos;t follow that answer&rdquo;. When off, the report covers it instead.</> },
  { key: "endOnEmpty", icon: "micOff", text: <>When off, the interviewer keeps asking for as long as the person stays.</> },
  { key: "endOnInsults", icon: "warning", text: <>One spoken warning first, then the interview ends. When off, insults and hateful language are only noted in the report.</> },
  { key: "countHesitations", icon: "chart", text: <>When off, they&apos;re listed under the recording but aren&apos;t marked on it, and don&apos;t add to the flag. &ldquo;Um&rdquo; and &ldquo;uh&rdquo; always count.</> },
  { key: "flagShortFollowups", icon: "timer", text: <>When off, only main answers have a 30-second minimum, because a short reply to a follow-up is often enough.</> },
];

function SpecNote({ k, rules }: { k: keyof InterviewRules; rules: InterviewRules }) {
  const d = departures(k, rules);
  return d.length ? (
    <span className="chip flag" style={{ alignSelf: "flex-start", marginTop: 4 }}>
      <Icon name="warning" size={16} />
      Departs from the spec: {d.join(" and ")}
    </span>
  ) : (
    <span className="chip ok" style={{ alignSelf: "flex-start", marginTop: 4 }}>
      <Icon name="check" size={16} />
      Follows the spec
    </span>
  );
}

export function RulesView({ initial }: { initial: SavedRules }) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [snack, setSnack] = useState<string | null>(null);
  const { rules, changes } = saved;
  const toReset = changedRules(rules, SPEC_RULES);

  async function save(body: { rules: Partial<InterviewRules> } | { reset: true }) {
    setBusy(true);
    setErr(null);
    const r = await api<SavedRules>("/api/team/rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) return setErr(`That wasn't saved. ${r.error}`);
    setSaved(r.data);
    setSnack("Saved. New interviews use these rules.");
  }

  return (
    <main className="page narrow">
      <div className="page-head">
        <div className="stack-sm">
          <Link href="/team" className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="arrowBack" size={18} />
            Team view
          </Link>
          <h1>Interview rules</h1>
          <p className="muted">These apply to everyone&apos;s new interviews. An interview keeps the rules it started with, so a change never affects one in progress.</p>
        </div>
      </div>
      <div className="stack">
        {err ? <Banner kind="error">{err}</Banner> : null}
        <section className="card" aria-label="Rules">
          <div className="setting">
            <span className="setting-icon" aria-hidden="true">
              <Icon name="replay" size={22} />
            </span>
            <div className="setting-text">
              <label htmlFor="r-followups" className="setting-label">{RULE_NAMES.followups}</label>
              <div id="r-followups-d" className="muted small">A follow-up always refers to something the person said. &ldquo;Smart&rdquo; means the extra ones are asked only when the answer leads to them, such as when the result is missing.</div>
              <select id="r-followups" className="rule-select" aria-describedby="r-followups-d" value={rules.followups} disabled={busy} onChange={(e) => save({ rules: { followups: e.target.value as InterviewRules["followups"] } })}>
                {FOLLOWUP_RULES.map((r) => (
                  <option key={r} value={r}>{FOLLOWUP_NAMES[r]}</option>
                ))}
              </select>
              <SpecNote k="followups" rules={rules} />
            </div>
            <span />
          </div>
          {SWITCHES.map(({ key, icon, text }) => (
            <div key={key} className="setting">
              <span className="setting-icon" aria-hidden="true">
                <Icon name={icon} size={22} />
              </span>
              <div className="setting-text">
                <label htmlFor={`r-${key}`} className="setting-label">{RULE_NAMES[key]}</label>
                <div id={`r-${key}-d`} className="muted small">{text}</div>
                <SpecNote k={key} rules={rules} />
              </div>
              <button id={`r-${key}`} type="button" role="switch" aria-checked={rules[key]} aria-describedby={`r-${key}-d`} className="switch" disabled={busy} onClick={() => save({ rules: { [key]: !rules[key] } })}>
                <span className="switch-thumb">{rules[key] ? <Icon name="check" size={14} /> : null}</span>
              </button>
            </div>
          ))}
          <p className="muted small" style={{ marginTop: 8 }}>Always on: threats end the interview, and if someone says they may hurt themselves, it stops and shows where to get help.</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-tonal" disabled={busy || !toReset.length} onClick={() => setConfirm(true)}>
              <Icon name="refresh" size={18} />
              Reset to spec
            </button>
            {toReset.length ? null : <span className="muted small">Every rule follows the spec.</span>}
          </div>
        </section>

        <section className="card stack-sm" aria-labelledby="r-changes">
          <h2 id="r-changes">Changes</h2>
          {changes.length ? (
            <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
              {changes.map((c, k) => (
                <li key={k} className="small" style={{ overflowWrap: "anywhere" }}>
                  <strong>{RULE_NAMES[c.rule] ?? c.rule}</strong>: {c.from} → {c.to}
                  <span className="muted"> · {c.by}, <LocalDate iso={c.at} withTime /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No one has changed these yet.</p>
          )}
        </section>
      </div>

      <ConfirmDialog open={confirm} title="Reset to spec?" confirmLabel="Reset" busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => save({ reset: true })}>
        This changes, for everyone&apos;s new interviews:
        <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
          {RULE_KEYS.filter((k) => toReset.includes(k)).map((k) => (
            <li key={k}>
              {RULE_NAMES[k]}: {ruleValue(k, rules)} → {ruleValue(k, SPEC_RULES)}
            </li>
          ))}
        </ul>
        {toReset.includes("endOnInsults") ? <p style={{ marginTop: 8 }}>Insults and hateful language will no longer end an interview.</p> : null}
      </ConfirmDialog>
      <Snackbar message={snack} onDone={() => setSnack(null)} />
    </main>
  );
}
