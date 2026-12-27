"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { api, Banner } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { MIC_PREF_KEY } from "@/lib/settings";
import { lengthNote } from "@/lib/types";
import { checkSupport, getMic, listMics, micHelpKind, startLoudness, unlockAudio, VOICE_BASELINE_KEY, watchLevel, type MicError, type SupportResult } from "@/lib/client/audio";
import { baselineFrom } from "@/lib/tone";
import { LanguagePicker, useLanguages } from "./LanguagePicker";

interface Cap {
  exempt: boolean;
  used: number;
  left: number | null;
  cap: number;
  resetsAt: string;
  role: string;
}

type MicState = { kind: "idle" } | { kind: "asking" } | { kind: "live"; heard: boolean } | { kind: "error"; error: MicError };

function MicHelp({ error }: { error: MicError }) {
  if (error === "notfound")
    return (
      <Banner kind="error">
        <strong>No microphone found.</strong> Plug in or turn on a microphone (or headset), then click Check microphone again.
      </Banner>
    );
  if (error === "busy")
    return (
      <Banner kind="error">
        <strong>Your microphone is being used by another app.</strong> Close other apps or tabs that use it (video calls, recorders), then click Check microphone again.
      </Banner>
    );
  if (error === "denied") {
    const kind = micHelpKind();
    const steps =
      kind === "safari-mobile"
        ? ["Open the iPhone/iPad Settings app → Apps → Safari → Microphone, and choose Ask or Allow.", "Come back here, reload the page, and allow the microphone when asked."]
        : kind === "safari-desktop"
          ? ["In the menu bar, choose Safari → Settings for This Website (or Settings → Websites → Microphone).", "Set Microphone to Allow for this site.", "Reload the page and click Check microphone."]
          : kind === "mobile"
            ? ["Tap the icon left of the address bar → Permissions (or Site settings) → Microphone → Allow.", "If it's still blocked, check that your browser has microphone permission in your phone's Settings → Apps → your browser.", "Reload the page and tap Check microphone."]
            : ["Click the icon at the left of the address bar (a lock or sliders).", "Set Microphone to Allow. If it's missing, open Site settings and allow it there.", "Also check your computer allows the browser to use the microphone (Windows: Settings → Privacy & security → Microphone; Mac: System Settings → Privacy & Security → Microphone).", "Reload the page and click Check microphone."];
    return (
      <Banner kind="error">
        <strong>Microphone access is blocked.</strong> The interview can&apos;t start without it. To turn it on:
        <ol>
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </Banner>
    );
  }
  return (
    <Banner kind="error">
      <strong>We couldn&apos;t open your microphone.</strong> Check that it&apos;s connected and allowed for this site, then try again.
    </Banner>
  );
}

export function SetupClient({ initialLength = "short", initialRole = "", followupText, typed = false }: { initialLength?: "short" | "standard"; initialRole?: string; followupText: string; typed?: boolean }) {
  const router = useRouter();
  const [support, setSupport] = useState<SupportResult | null>(null);
  const [cap, setCap] = useState<Cap | null>(null);
  const [capErr, setCapErr] = useState<string | null>(null);
  const [role, setRole] = useState(initialRole);
  const [length, setLength] = useState<"short" | "standard">(initialLength);
  const [mic, setMic] = useState<MicState>({ kind: "idle" });
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [deviceLabel, setDeviceLabel] = useState<string>("");
  const [starting, setStarting] = useState<string | null>(null);
  const [startErr, setStartErr] = useState<string | null>(null);
  const stopLevel = useRef<(() => void) | null>(null);
  const heardMs = useRef(0);

  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  const loadCap = useCallback(async () => {
    const r = await api<Cap>(`/api/cap?tz=${encodeURIComponent(tz)}`);
    if (r.ok) {
      setCap(r.data);
      setCapErr(null);
    } else setCapErr(r.error);
  }, [tz]);

  useEffect(() => {
    try {
      const pref = localStorage.getItem(MIC_PREF_KEY);
      if (pref) setDeviceId(pref);
    } catch {}
    setSupport(checkSupport());
    loadCap();
    return () => stopLevel.current?.();
  }, [loadCap]);

  // Re-check the cap when the day rolls over
  useEffect(() => {
    if (!cap || cap.exempt || (cap.left ?? 0) > 0) return;
    const ms = Date.parse(cap.resetsAt) - Date.now();
    if (ms <= 0 || ms > 86_400_000) return;
    const t = setTimeout(loadCap, ms + 2000);
    return () => clearTimeout(t);
  }, [cap, loadCap]);

  const checkMic = useCallback(
    async (id?: string) => {
      setMic({ kind: "asking" });
      stopLevel.current?.();
      await unlockAudio();
      let r = await getMic(id ?? (deviceId || null));
      if (!r.ok && r.error === "notfound" && (id ?? deviceId)) r = await getMic(null); // preferred mic unplugged: use the default
      if (!r.ok) {
        setMic({ kind: "error", error: r.error });
        return;
      }
      const track = r.stream.getAudioTracks()[0];
      setDeviceLabel(track?.label || "Default microphone");
      const list = await listMics();
      setDevices(list);
      const settings = track?.getSettings?.();
      if (settings?.deviceId) setDeviceId(settings.deviceId);
      heardMs.current = 0;
      setMic({ kind: "live", heard: false });
      track?.addEventListener("ended", () => setMic({ kind: "error", error: "notfound" }));
      let last = performance.now();
      const stopWatch = watchLevel(r.stream, (v) => {
        setLevel(v);
        const now = performance.now();
        if (v > 0.12) heardMs.current += now - last;
        last = now;
        if (heardMs.current > 350) setMic((m) => (m.kind === "live" && !m.heard ? { kind: "live", heard: true } : m));
      });
      // The candidate's normal speaking level, for the "shouting" check during the interview.
      const meter = startLoudness(r.stream);
      stopLevel.current = () => {
        stopWatch();
        const b = baselineFrom(meter.stop());
        try {
          if (b !== null) sessionStorage.setItem(VOICE_BASELINE_KEY, String(b));
        } catch {}
      };
    },
    [deviceId],
  );

  const langs = useLanguages(role);
  const capReached = !!cap && !cap.exempt && (cap.left ?? 0) <= 0;
  const micReady = mic.kind === "live" && mic.heard;
  // The AI grader's test account types its answers, so it needs no microphone and no recording support.
  const canStart = (typed || (!!support?.ok && micReady)) && !!cap && !capReached && !starting;

  const failStart = async (id: string) => {
    const f = await api<{ refunded: boolean }>(`/api/interviews/${id}/fail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "AI timeout or error while preparing questions" }) });
    const refunded = f.ok ? f.data.refunded : false;
    setStarting(null);
    setStartErr(`The interviewer still couldn't prepare your questions, so this attempt was saved as failed. ${refunded ? "It doesn't count toward your daily limit." : "It couldn't be confirmed as an AI failure, so it counts toward your daily limit."} Please try again in a minute.`);
    loadCap();
  };

  const start = async () => {
    if (!canStart) return;
    setStartErr(null);
    setStarting("Preparing your interview…");
    await unlockAudio();
    const r = await api<{ id: string }>("/api/interviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetRole: role, length, timezone: tz, languages: langs.languages }),
    });
    if (r.ok) {
      stopLevel.current?.();
      router.push(`/interview/${r.data.id}`);
      return;
    }
    const id = (r.data as { id?: string } | undefined)?.id;
    if (r.code === "ai" && id) {
      // Spec: tell the user in plain words and retry once
      setStarting("The interviewer didn't respond in time. Trying again…");
      const r2 = await api(`/api/interviews/${id}/prepare`, { method: "POST" });
      if (r2.ok) {
        stopLevel.current?.();
        router.push(`/interview/${id}`);
        return;
      }
      await failStart(id);
      return;
    }
    setStarting(null);
    setStartErr(r.error);
    if (r.code === "cap") loadCap();
  };

  const resetText = cap
    ? new Date(cap.resetsAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })
    : "";

  return (
    <main className="page narrow">
      <div className="page-head">
        <div className="stack-sm">
          <h1>New interview</h1>
          <p className="muted">
            Behavioral interview.{" "}
            {cap ? (cap.exempt ? (typed ? "Test account: no daily limit." : "Team account: no daily limit.") : `${cap.left} of ${cap.cap} interviews left today.`) : capErr ? null : "Checking today's limit…"}
          </p>
        </div>
      </div>

      <div className="stack">
        {!typed && support && !support.ok ? (
          <Banner kind="error">
            <strong>{support.title}</strong> {support.reason}
          </Banner>
        ) : null}
        {support?.ok && !support.liveTranscript ? (
          <Banner kind="info">
            <strong>No live transcript in this browser.</strong> You won&apos;t see your words on screen as you speak. Your answers are still recorded and transcribed for your report.
          </Banner>
        ) : null}
        {capErr ? <Banner kind="error">{capErr} <button className="btn btn-text btn-sm" onClick={loadCap}>Try again</button></Banner> : null}
        {capReached ? (
          <Banner kind="warn">
            <strong>You&apos;ve used all {cap!.cap} interviews for today.</strong> Your limit resets at {resetText} (midnight your time). You can still review past interviews in <Link href="/history">History</Link>.
          </Banner>
        ) : null}

        <section className="card stack" aria-labelledby="s-int">
          <h2 id="s-int">Interview</h2>
          <TextField
            id="role"
            label="Target role (optional)"
            placeholder="e.g. Software intern"
            maxLength={80}
            value={role}
            onChange={setRole}
            autoComplete="organization-title"
            help="The questions will fit this role. Leave it empty for general questions."
          />
          <LanguagePicker {...langs} />
          <div className="field">
            <label id="len-label">Length</label>
            <div className="segmented" role="group" aria-labelledby="len-label" style={{ maxWidth: 600 }}>
              <button type="button" aria-pressed={length === "short"} onClick={() => setLength("short")}>
                {length === "short" ? <Icon name="check" size={18} /> : null}Short <span className="sub">{lengthNote("short")}</span>
              </button>
              <button type="button" aria-pressed={length === "standard"} onClick={() => setLength("standard")}>
                {length === "standard" ? <Icon name="check" size={18} /> : null}Standard <span className="sub">{lengthNote("standard")}</span>
              </button>
            </div>
            <span className="help">{followupText}</span>
          </div>
        </section>

        <section className="card stack" aria-labelledby="s-mic">
          <div className="row">
            <h2 id="s-mic">Microphone check</h2>
            <span className="spacer" />
            {micReady ? (
              <span className="chip ok">
                <Icon name="check" size={16} />
                We can hear you
              </span>
            ) : mic.kind === "live" ? (
              <span className="chip info">Say a few words to test it</span>
            ) : null}
          </div>
          {typed ? (
            <p className="muted small" style={{ margin: 0 }}>Not needed: this test account types its answers instead of speaking.</p>
          ) : null}
          {!typed && (mic.kind === "idle" || mic.kind === "asking") ? (
            <div className="row">
              <button className="btn btn-tonal" onClick={() => checkMic()} disabled={mic.kind === "asking" || !support?.ok}>
                {mic.kind === "asking" ? <span className="spinner" /> : <Icon name="mic" />}
                Check microphone
              </button>
              <span className="muted small">Your browser will ask for permission to use the microphone.</span>
            </div>
          ) : null}
          {mic.kind === "error" ? (
            <>
              <MicHelp error={mic.error} />
              <div>
                <button className="btn btn-tonal" onClick={() => checkMic()}>
                  <Icon name="refresh" />
                  Check microphone again
                </button>
              </div>
            </>
          ) : null}
          {mic.kind === "live" ? (
            <div className="stack-sm">
              <div className="meter" aria-label="Microphone level" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
                <i style={{ width: `${Math.round(level * 100)}%` }} />
              </div>
              <p className="muted small">{micReady ? "Your voice is coming through. You're ready to start." : "Say a few words, for example your name and the role you're practicing for."}</p>
              {devices.length > 1 ? (
                <TextField
                  kind="select"
                  id="mic-sel"
                  label="Microphone"
                  value={deviceId}
                  onChange={(v) => {
                    setDeviceId(v);
                    checkMic(v);
                  }}
                >
                  {devices.map((d, k) => (
                    <option key={d.deviceId || k} value={d.deviceId}>
                      {d.label || `Microphone ${k + 1}`}
                    </option>
                  ))}
                </TextField>
              ) : (
                <p className="small">
                  <span className="muted">Microphone: </span>
                  {deviceLabel}
                </p>
              )}
            </div>
          ) : null}
        </section>

        <section className="card stack">
          {startErr ? <Banner kind="error">{startErr}</Banner> : null}
          <div className="row">
            <button className="btn btn-filled btn-lg" disabled={!canStart} onClick={start}>
              {starting ? <span className="spinner" /> : <Icon name="mic" />}
              {starting ? "Starting…" : "Start interview"}
            </button>
            {starting ? <span className="muted">{starting}</span> : null}
          </div>
          {!starting ? (
            <p className="muted small">
              {capReached
                ? `Start is available again at ${resetText}.`
                : typed
                  ? "The interviewer will speak first. Type each answer, then click Done answering."
                  : support && !support.ok
                  ? "See the message at the top of this page to start."
                  : !micReady
                    ? "Finish the microphone check to start."
                    : "The interviewer will speak first. Answer out loud, and click Done answering when you're finished. Pausing never ends your turn."}
            </p>
          ) : null}
          <p className="muted tiny">Using headphones gives the cleanest recording.</p>
        </section>
      </div>
    </main>
  );
}
