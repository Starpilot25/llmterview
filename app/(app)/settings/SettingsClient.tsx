"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { api, Banner, LocalDate, Snackbar } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { MIC_PREF_KEY, type UserSettings } from "@/lib/settings";

type Tab = "general" | "advanced" | "account";
const TABS: { id: Tab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "advanced", label: "Advanced" },
  { id: "account", label: "Account" },
];

function Switch({ id, label, description, icon, checked, onChange, disabled }: { id: string; label: string; description: ReactNode; icon: IconName; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="setting">
      <span className="setting-icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <div className="setting-text">
        <label htmlFor={id} className="setting-label">
          {label}
        </label>
        <div id={`${id}-d`} className="muted small">
          {description}
        </div>
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-describedby={`${id}-d`} className="switch" onClick={() => onChange(!checked)} disabled={disabled}>
        <span className="switch-thumb">{checked ? <Icon name="check" size={14} /> : null}</span>
      </button>
    </div>
  );
}

export function SettingsClient({ initial, account }: { initial: UserSettings; account: { name: string; email: string; role: string; firstSignInAt: string; noticeAcceptedAt: string | null } }) {
  const [tab, setTab] = useState<Tab>("general");
  const [s, setS] = useState<UserSettings>(initial);
  const [role, setRole] = useState(initial.defaultRole);
  const [snack, setSnack] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState("");
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ general: null, advanced: null, account: null });

  useEffect(() => {
    const h = window.location.hash.slice(1) as Tab;
    if (TABS.some((t) => t.id === h)) setTab(h);
    try {
      setMic(localStorage.getItem(MIC_PREF_KEY) ?? "");
    } catch {}
    navigator.mediaDevices?.enumerateDevices?.().then((d) => setMics(d.filter((x) => x.kind === "audioinput" && x.deviceId))).catch(() => {});
  }, []);

  const save = async (patch: Partial<UserSettings>, msg = "Saved") => {
    const prev = s;
    const next = { ...s, ...patch };
    setS(next);
    setErr(null);
    const r = await api<UserSettings>("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (r.ok) {
      setS(r.data);
      setSnack(msg);
    } else {
      setS(prev);
      setErr(`${r.error} Your change wasn't saved.`);
    }
  };

  const go = (t: Tab, focus = false) => {
    setTab(t);
    try {
      history.replaceState(null, "", `#${t}`);
    } catch {}
    if (focus) tabRefs.current[t]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    if (e.key === "ArrowRight") go(TABS[(i + 1) % TABS.length].id, true);
    else if (e.key === "ArrowLeft") go(TABS[(i + TABS.length - 1) % TABS.length].id, true);
    else if (e.key === "Home") go(TABS[0].id, true);
    else if (e.key === "End") go(TABS[TABS.length - 1].id, true);
    else return;
    e.preventDefault();
  };

  return (
    <main className="page narrow">
      <div className="page-head">
        <div className="stack-sm">
          <h1>Settings</h1>
          <p className="muted">Changes save as you make them and apply to your next interview.</p>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Settings sections" onKeyDown={onKey} style={{ marginBottom: 16 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            role="tab"
            id={`tab-${t.id}`}
            aria-controls={`panel-${t.id}`}
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => go(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {err ? <div style={{ marginBottom: 16 }}><Banner kind="error">{err}</Banner></div> : null}

      {tab === "general" ? (
        <section id="panel-general" role="tabpanel" aria-labelledby="tab-general" className="card stack">
          <h2>Interview defaults</h2>
          <p className="muted small">These fill in the Setup screen. You can still change them for each interview.</p>
          <div className="field">
            <span className="setting-label" id="dlen">Default length</span>
            <div className="segmented" role="group" aria-labelledby="dlen">
              <button type="button" aria-pressed={s.defaultLength === "short"} onClick={() => save({ defaultLength: "short" })}>
                {s.defaultLength === "short" ? <Icon name="check" size={18} /> : null}Short <span className="sub">3 questions</span>
              </button>
              <button type="button" aria-pressed={s.defaultLength === "standard"} onClick={() => save({ defaultLength: "standard" })}>
                {s.defaultLength === "standard" ? <Icon name="check" size={18} /> : null}Standard <span className="sub">5 questions</span>
              </button>
            </div>
          </div>
          <form
            className="stack-sm"
            onSubmit={(e) => {
              e.preventDefault();
              save({ defaultRole: role });
            }}
          >
            <TextField id="drole" label="Default target role" placeholder="e.g. Software intern" maxLength={80} value={role} onChange={setRole} help="Leave empty for general questions." />
            <div>
              <button type="submit" className="btn btn-tonal btn-sm" disabled={role.trim() === s.defaultRole}>
                Save role
              </button>
            </div>
          </form>
          <div className="stack-sm">
            {mics.length ? (
              <TextField
                kind="select"
                id="dmic"
                label="Preferred microphone"
                value={mic}
                onChange={(v) => {
                  setMic(v);
                  try {
                    if (v) localStorage.setItem(MIC_PREF_KEY, v);
                    else localStorage.removeItem(MIC_PREF_KEY);
                  } catch {}
                  setSnack("Saved on this device");
                }}
                help="Saved on this device only, because microphones differ between devices."
              >
                <option value="">System default</option>
                {mics.map((m, k) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label || `Microphone ${k + 1}`}
                  </option>
                ))}
              </TextField>
            ) : (
              <p className="muted small">To pick a preferred microphone, run the microphone check on the Setup screen once, then come back here.</p>
            )}
          </div>
        </section>
      ) : null}

      {tab === "advanced" ? (
        <section id="panel-advanced" role="tabpanel" aria-labelledby="tab-advanced" className="card stack">
          <h2>Advanced</h2>
          <Switch
            id="xt"
            icon="timer"
            label="Offer “+2 minutes” when time is running out"
            description={
              <>
                Answers stop at 3:00. With this on, the warning 30 seconds before the end has a <strong>+2 minutes</strong> button you can use as often as you need. The report then flags an answer as long only above two thirds of its time.
              </>
            }
            checked={s.extraTimeButton}
            onChange={(v) => save({ extraTimeButton: v }, v ? "“+2 minutes” is on" : "“+2 minutes” is off")}
          />
          <Switch
            id="cam"
            icon="camera"
            label="Show my camera during the interview"
            description="A mirror of your camera next to the question, to practice eye contact and posture. It's never recorded, saved or sent anywhere, and your browser will ask for camera permission."
            checked={s.cameraSelfView}
            onChange={(v) => save({ cameraSelfView: v }, v ? "Camera self-view is on" : "Camera self-view is off")}
          />
          <Switch
            id="focus"
            icon="visibilityOff"
            label="Focus mode"
            description="Hides the live transcript and the running timer, so you can concentrate on answering. You can still show the transcript during the interview, and time warnings still appear."
            checked={s.focusMode}
            onChange={(v) => save({ focusMode: v }, v ? "Focus mode is on" : "Focus mode is off")}
          />
          <Switch
            id="repeats"
            icon="replay"
            label="Feedback on stuttering and repeated words"
            description="The report points out when sounds or words were often repeated, since a real interviewer may notice. Turn this off if you stutter, or just don't want it mentioned. Either way, the interviewer never comments on it, and it never counts as rambling or nerves."
            checked={s.repeatFeedback}
            onChange={(v) => save({ repeatFeedback: v }, v ? "Feedback on repeated words is on" : "Feedback on repeated words is off")}
          />
          <Switch
            id="structure"
            icon="chart"
            label="Answer structure hints and grade"
            description="Adds a hint button to each question that shows a good way to organize your answer, such as STAR (Situation, Task, Action, Result). The report then grades how closely you followed it, whether or not you opened the hint. With this off, the report still recommends a structure for each question, without a grade."
            checked={s.structureGrading}
            onChange={(v) => save({ structureGrading: v }, v ? "Structure hints and grade are on" : "Structure hints and grade are off")}
          />
        </section>
      ) : null}

      {tab === "account" ? (
        <section id="panel-account" role="tabpanel" aria-labelledby="tab-account" className="card stack">
          <h2>Account</h2>
          <dl className="kv">
            <dt>Name</dt>
            <dd>{account.name}</dd>
            <dt>Email</dt>
            <dd>{account.email}</dd>
            <dt>Account type</dt>
            <dd>{account.role === "user" ? "User" : account.role === "team" ? "Team (no daily limit)" : "Instructor (no daily limit)"}</dd>
            <dt>First signed in</dt>
            <dd>
              <LocalDate iso={account.firstSignInAt} withYear />
            </dd>
          </dl>
          <p className="muted small">Your name and email come from your Google account.</p>
          <div className="stack-sm">
            <h3>Recording notice</h3>
            <p className="small">
              You accepted on <LocalDate iso={account.noticeAcceptedAt} withYear />:
            </p>
            <ul className="small" style={{ margin: 0, paddingLeft: 20 }}>
              <li>Your voice and transcript are recorded and saved.</li>
              <li>The team and the instructor can read and hear them to improve the product.</li>
              <li>Deleting an interview removes it from your History, but the team keeps its copy.</li>
            </ul>
          </div>
          <div>
            <button
              className="btn btn-tonal"
              onClick={async () => {
                await api("/api/auth/signout", { method: "POST" });
                window.location.href = "/";
              }}
            >
              <Icon name="logout" size={18} />
              Sign out
            </button>
          </div>
        </section>
      ) : null}
      <Snackbar message={snack} onDone={() => setSnack(null)} />
    </main>
  );
}
