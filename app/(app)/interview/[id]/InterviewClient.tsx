"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { api, Banner, ConfirmDialog } from "@/components/ui";
import { currentMic, getMic, isAudioUnlocked, playAudio, playStream, startLoudness, startRecording, unlockAudio, VOICE_BASELINE_KEY, type Recording } from "@/lib/client/audio";
import { summarizeLoudness } from "@/lib/tone";
import { formatDuration } from "@/lib/measures";
import { ANSWER_MAX_SEC } from "@/lib/types";
import { DEFAULT_SETTINGS, EXTRA_TIME_SEC, type UserSettings } from "@/lib/settings";
import { languageName } from "@/lib/languages";
import { canSkipAudio } from "@/lib/grader";
import { askKind, REPEAT_WINDOW_SEC, type AskKind } from "@/lib/repeat";
import { STRUCTURES, type StructureId } from "@/lib/structure";

const WARN_BEFORE_SEC = 30;

interface PTurn {
  id: string;
  order: number;
  kind: "question" | "followup";
  mainIndex: number;
  text: string;
  parentText?: string | null;
  followupNumber?: number | null;
  toneNote?: string | null;
  simplerText?: string | null;
}

/** What the interviewer says aloud for a turn: the question, a simpler wording of it, the time limit, that it's an AI, or a request for English. */
type Clip = "question" | "simpler" | "time" | "ai" | "english";

type Phase = "gate" | "loading" | "speaking" | "listening" | "processing" | "ending" | "failed" | "error";

type AskRes = { kind: "say"; turn: PTurn } | { kind: "next"; turn: PTurn } | { kind: "done"; status: string };
type SubmitRes = { kind: "empty"; noise?: boolean } | { kind: "language"; code: string; name: string; canAdd: boolean } | { kind: "ask"; ask: AskKind } | { kind: "next"; turn: PTurn } | { kind: "done"; status: string };

/** The recommended structure, hidden until asked for. It stays open through the question's follow-ups. */
function StructureHint({ id, followup }: { id: StructureId; followup: boolean }) {
  const [open, setOpen] = useState(false);
  const s = STRUCTURES[id];
  return (
    <div className="hint">
      <button type="button" className="btn btn-text btn-sm" aria-expanded={open} aria-controls="structure-hint" onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? "visibilityOff" : "visibility"} size={18} />
        {open ? "Hide suggested structure" : "Show suggested structure"}
      </button>
      <div id="structure-hint" className="hint-body" hidden={!open}>
        <strong>{s.name}</strong>
        {followup ? <p className="muted small">This is for the whole question. In a follow-up, just add what you haven&apos;t said yet.</p> : null}
        <dl className="st-parts">
          {s.parts.map((p) => (
            <div key={p.key}>
              <dt>{p.name}</dt>
              <dd>{p.what}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function InterviewClient(props: { interviewId: string; numQuestions: number; targetRole: string | null; languages: string[]; structures: StructureId[]; initialTurn: PTurn | null; lastAnswered: boolean; settings?: UserSettings; typed?: boolean }) {
  const { interviewId: id, numQuestions } = props;
  const settings = props.settings ?? DEFAULT_SETTINGS;
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [turn, setTurn] = useState<PTurn | null>(props.initialTurn);
  const [notice, setNotice] = useState<{ kind: "warn" | "error" | "info"; text: string } | null>(null);
  const [languages, setLanguages] = useState(props.languages);
  // Offered after an answer in a language that isn't on
  const [offer, setOffer] = useState<{ code: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const [hideTranscript, setHideTranscript] = useState(settings.focusMode);
  const [limit, setLimit] = useState(ANSWER_MAX_SEC);
  const limitRef = useRef(ANSWER_MAX_SEC);
  const extensions = useRef(0);
  const [cam, setCam] = useState<"off" | "on" | "hidden" | "error">("off");
  const camStream = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [level, setLevel] = useState(0);
  const [fatal, setFatal] = useState<string | null>(null);

  const rec = useRef<Recording | null>(null);
  const player = useRef<{ stop: () => void } | null>(null);
  const timer = useRef<number | null>(null);
  const startAt = useRef(0);
  const finished = useRef(false);
  const busy = useRef(false);
  const autoSubmitRef = useRef<() => void>(() => {});
  const transcriptRef = useRef<HTMLDivElement>(null);
  // "Repeat the question": by voice at the start of an answer, or with the button.
  const repeats = useRef(0);
  const repeatRef = useRef<() => void>(() => {});
  const askRef = useRef<(k: Exclude<AskKind, "repeat">) => void>(() => {});
  const turnRef = useRef<PTurn | null>(props.initialTurn);
  // The AI grader's test account types its answers: no microphone, no recording (class requirement).
  const typedMode = !!props.typed;
  const [typedText, setTypedText] = useState("");
  const typingActive = useRef(false);
  const firstKeyAt = useRef<number | null>(null);
  const typedBox = useRef<HTMLTextAreaElement>(null);
  // Set by Skip audio for the clip that is loading or playing (test account only).
  const skipped = useRef(false);
  const [skipping, setSkipping] = useState(false);
  const answering = () => !!rec.current || typingActive.current;
  const audioCache = useRef<{ id: string; bytes: ArrayBuffer } | null>(null);
  const [repeatNote, setRepeatNote] = useState("");
  const [refunded, setRefunded] = useState(true);
  // Loudness of the current answer, compared with the mic check (or earlier answers) to spot shouting.
  const meter = useRef<{ stop: () => number[] } | null>(null);
  const priorMedians = useRef<number[]>([]);
  const baseline = () => {
    try {
      const v = sessionStorage.getItem(VOICE_BASELINE_KEY);
      if (v !== null && Number.isFinite(Number(v))) return Number(v);
    } catch {}
    const m = [...priorMedians.current].sort((a, b) => a - b);
    return m.length ? m[Math.floor(m.length / 2)] : null;
  };

  const startCamera = useCallback(async () => {
    if (!settings.cameraSelfView || camStream.current) return;
    try {
      camStream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 } }, audio: false });
      setCam("on");
    } catch {
      setCam("error");
    }
  }, [settings.cameraSelfView]);
  const stopCamera = () => {
    camStream.current?.getTracks().forEach((tr) => tr.stop());
    camStream.current = null;
  };
  useEffect(() => {
    if (cam === "on" && videoRef.current && camStream.current) {
      videoRef.current.srcObject = camStream.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cam]);

  const clearTimer = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };

  // Heartbeat + tab-close handling (spec: connection lost or tab closed => ended early)
  useEffect(() => {
    const hb = window.setInterval(() => {
      if (!finished.current) fetch(`/api/interviews/${id}/heartbeat`, { method: "POST", keepalive: true }).catch(() => {});
    }, 30000);
    const onHide = () => {
      if (!finished.current) navigator.sendBeacon?.(`/api/interviews/${id}/end?reason=abandoned`);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(hb);
      window.removeEventListener("pagehide", onHide);
    };
  }, [id]);

  useEffect(() => {
    if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [finalText, interim]);

  /** The spec's failure rule: say so in plain words, retry once, then save what was captured: as failed, or as ended early if the connection was lost. */
  const withRetry = useCallback(
    async <T,>(what: string, fn: () => Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; code?: string }>): Promise<T | null> => {
      let r = await fn();
      if (r.ok) return r.data;
      const retryable = r.code === "ai" || r.code === "network" || r.code === "server" || r.status >= 500 || r.status === 0;
      if (!retryable) {
        if (r.code === "ended" || r.code === "stale_turn") {
          finished.current = true;
          router.replace(`/interviews/${id}`);
          return null;
        }
        setFatal(r.error);
        setPhase("error");
        return null;
      }
      setNotice({ kind: "warn", text: `${r.error} Trying again…` });
      r = await fn();
      if (r.ok) {
        setNotice(null);
        return r.data;
      }
      // Second failure: the server decides which it was
      finished.current = true;
      rec.current?.cancel();
      player.current?.stop();
      clearTimer();
      const f = await api<{ refunded: boolean }>(`/api/interviews/${id}/fail`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: `${what}: ${r.code === "network" ? "connection problem" : "AI service error or timeout"}` }),
      });
      setRefunded(f.ok ? f.data.refunded : false);
      setNotice(null);
      setPhase("failed");
      return null;
    },
    [id, router],
  );

  const listen = useCallback(async () => {
    if (typedMode) {
      setTypedText("");
      firstKeyAt.current = null;
      setLiveNote(null);
      setElapsed(0);
      limitRef.current = ANSWER_MAX_SEC;
      extensions.current = 0;
      setLimit(ANSWER_MAX_SEC);
      typingActive.current = true;
      startAt.current = performance.now();
      setPhase("listening");
      clearTimer();
      timer.current = window.setInterval(() => {
        const s = (performance.now() - startAt.current) / 1000;
        setElapsed(s);
        if (s >= limitRef.current) autoSubmitRef.current();
      }, 250);
      return;
    }
    const mic = currentMic();
    if (!mic) {
      setPhase("gate");
      return;
    }
    setFinalText("");
    setInterim("");
    setLiveNote(null);
    setElapsed(0);
    limitRef.current = ANSWER_MAX_SEC;
    extensions.current = 0;
    setLimit(ANSWER_MAX_SEC);
    const tok = await api<{ token: string; languages: string[]; terms: string[] }>(`/api/interviews/${id}/live-token`, { method: "POST" });
    try {
      rec.current = await startRecording(mic, tok.ok ? tok.data : null, {
        onTranscript: (f, i) => {
          setFinalText(f);
          setInterim(i);
          // Only a finished phrase (after a pause) at the very start of the answer, and only if it is nothing but the request.
          if (!i && (performance.now() - startAt.current) / 1000 < REPEAT_WINDOW_SEC) {
            const ask = askKind(f);
            if (ask === "repeat") repeatRef.current();
            else if (ask) askRef.current(ask);
          }
        },
        onLiveError: (m) => setLiveNote(m),
      });
    } catch {
      setFatal("We couldn't start recording. Check that your microphone is still connected, then reload this page.");
      setPhase("error");
      return;
    }
    meter.current?.stop();
    meter.current = startLoudness(mic);
    startAt.current = performance.now();
    setPhase("listening");
    clearTimer();
    timer.current = window.setInterval(() => {
      const s = (performance.now() - startAt.current) / 1000;
      setElapsed(s);
      if (s >= limitRef.current) autoSubmitRef.current();
    }, 250);
  }, [id]);

  const speak = useCallback(
    async (t: PTurn, clip: Clip = t.simplerText ? "simpler" : "question") => {
      if (turnRef.current?.id !== t.id) {
        repeats.current = 0;
        setRepeatNote("");
      }
      turnRef.current = t;
      setTurn(t);
      // The last answer is already submitted or thrown away, so it doesn't stay on screen under the new question
      setFinalText("");
      setInterim("");
      setTypedText("");
      skipped.current = false;
      setSkipping(false);
      setPhase("speaking");
      const cached = audioCache.current?.id === `${t.id}:${clip}` ? audioCache.current.bytes : null;
      const load = () => withRetry<Response>("Interviewer voice", async () => {
        try {
          const res = await fetch(`/api/interviews/${id}/turns/${t.id}/audio?kind=${clip}`);
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            return { ok: false as const, status: res.status, error: j.error ?? "The interviewer's voice didn't load.", code: j.code };
          }
          return { ok: true as const, data: res };
        } catch {
          return { ok: false as const, status: 0, error: "Connection problem while loading the question.", code: "network" };
        }
      });
      const play = async (bytes: ArrayBuffer) => {
        const p = playAudio(bytes, setLevel);
        player.current = p;
        await p.done;
      };
      // The voice starts while the rest of it is still being made. If it breaks off, it's loaded once more.
      for (let tries = 1; ; tries++) {
        try {
          if (cached) {
            await play(cached);
            break;
          }
          const res = await load();
          if (!res || finished.current) return;
          if (skipped.current) {
            res.body?.cancel().catch(() => {}); // the server still saves the clip, for a replay
            break;
          }
          let bytes: ArrayBuffer | null;
          if (res.body && res.headers.get("content-type") === "audio/wav") {
            const p = playStream(res.body, setLevel);
            player.current = p;
            bytes = await p.done;
          } else {
            bytes = await res.arrayBuffer();
            await play(bytes);
          }
          if (bytes) audioCache.current = { id: `${t.id}:${clip}`, bytes };
          break;
        } catch {
          if (finished.current) return;
          if (skipped.current) break;
          if (tries < 2 && !cached) continue;
          setNotice({ kind: "info", text: "The question audio couldn't play on this device. Read the question above and answer when you're ready." });
          break;
        }
      }
      player.current = null;
      if (!finished.current) await listen();
    },
    [id, listen, withRetry],
  );

  /** Stops the voice; speak() then opens the answer box. If the voice is still loading, it's skipped once it arrives. */
  const skipAudio = () => {
    skipped.current = true;
    setSkipping(true);
    player.current?.stop();
  };
  useEffect(() => {
    if (phase === "listening" && skipped.current) typedBox.current?.focus(); // the Skip audio button is gone
  }, [phase]);

  const goToReport = useCallback(() => {
    finished.current = true;
    stopCamera();
    router.replace(`/interviews/${id}?new=1`);
  }, [id, router]);

  const submit = useCallback(
    async (opts: { auto?: boolean; endAfter?: boolean } = {}) => {
      if (busy.current || !answering() || !turn) return;
      busy.current = true;
      clearTimer();
      const r = rec.current;
      rec.current = null;
      const typedAnswer = typingActive.current ? typedText : null;
      const typedStartSec = firstKeyAt.current !== null ? (firstKeyAt.current - startAt.current) / 1000 : 0;
      const typedSec = (performance.now() - startAt.current) / 1000;
      typingActive.current = false;
      setPhase(opts.endAfter ? "ending" : "processing");
      const rec0 = r ? await r.stop() : null;
      const loud = summarizeLoudness(meter.current?.stop() ?? [], baseline());
      meter.current = null;
      if (loud.medianDb !== null) priorMedians.current.push(loud.medianDb);
      const res = await withRetry<SubmitRes>(opts.endAfter ? "Saving your last answer" : "Next question", () => {
        const fd = new FormData();
        if (rec0) {
          fd.append("audio", rec0.blob, `answer.${rec0.mime.includes("mp4") ? "m4a" : "webm"}`);
          fd.append("recordingSec", String(rec0.seconds));
          fd.append("liveSec", String(rec0.liveSeconds));
        } else {
          fd.append("typed", typedAnswer ?? "");
          fd.append("typedStartSec", String(Math.max(0, typedStartSec)));
          fd.append("recordingSec", String(typedSec));
          fd.append("liveSec", "0");
        }
        fd.append("autoSubmitted", String(!!opts.auto));
        fd.append("endAfter", String(!!opts.endAfter));
        fd.append("extensions", String(extensions.current));
        fd.append("repeats", String(repeats.current));
        fd.append("loudness", JSON.stringify(loud));
        return api<SubmitRes>(`/api/interviews/${id}/turns/${turn.id}/answer`, { method: "POST", body: fd });
      });
      busy.current = false;
      if (!res) return;
      if (res.kind === "empty") {
        if (opts.endAfter) {
          await api(`/api/interviews/${id}/end`, { method: "POST" });
          goToReport();
          return;
        }
        // Spec: nothing was transcribed => ask to repeat; never move on with an empty answer
        setNotice({ kind: "warn", text: res.noise ? "We heard sounds, but no words. Take your time, then answer the question. Recording has restarted." : "We didn't catch anything in that answer. Please answer the question again. Recording has restarted." });
        await listen();
        return;
      }
      if (res.kind === "language") {
        // A whole answer in a language that isn't on. Not held against anyone: ask for English, or offer to turn it on.
        setOffer(res.canAdd ? { code: res.code, name: res.name } : null);
        setNotice({ kind: "info", text: `That sounded like ${res.name}, which isn't on for this interview. Please answer again in English.` });
        await speak(turnRef.current ?? turn, "english");
        return;
      }
      setOffer(null);
      if (res.kind === "ask") {
        // The whole answer was a request, not an answer
        if (res.ask !== "repeat") askRef.current(res.ask);
        else {
          repeats.current += 1;
          setRepeatNote("Repeating the question. Your answer starts again after it.");
          await speak(turnRef.current ?? turn);
        }
        return;
      }
      setNotice(opts.auto ? { kind: "info", text: `Time's up for that answer (${formatDuration(limitRef.current)}), so it was submitted automatically.` } : null);
      if (res.kind === "done") {
        goToReport();
        return;
      }
      await speak(res.turn);
    },
    [goToReport, id, listen, speak, turn, typedText, withRetry],
  );

  useEffect(() => {
    autoSubmitRef.current = () => submit({ auto: true });
  }, [submit]);

  // Throws away what was recorded so far and plays the question again; the answer then starts fresh.
  const repeatQuestion = useCallback(() => {
    const t = turnRef.current;
    if (busy.current || !answering() || !t || finished.current) return;
    rec.current?.cancel();
    rec.current = null;
    typingActive.current = false;
    meter.current?.stop();
    meter.current = null;
    clearTimer();
    repeats.current += 1;
    setFinalText("");
    setInterim("");
    setNotice(null);
    setRepeatNote(`Repeating the question${repeats.current > 1 ? ` (${repeats.current} times so far)` : ""}. Your answer starts again after it.`);
    void speak(t);
  }, [speak]);
  useEffect(() => {
    repeatRef.current = repeatQuestion;
  }, [repeatQuestion]);

  // "What do you mean?", "How long do I have?", "Are you a bot?", "Skip": what was recorded so far is thrown away, the interviewer replies,
  // and the answer starts again (or the next question begins).
  const askQuestion = useCallback(
    async (ask: Exclude<AskKind, "repeat">) => {
      const t = turnRef.current;
      if (busy.current || !t || finished.current) return;
      busy.current = true;
      rec.current?.cancel();
      rec.current = null;
      typingActive.current = false;
      meter.current?.stop();
      meter.current = null;
      clearTimer();
      setFinalText("");
      setInterim("");
      setNotice(null);
      setPhase("processing");
      const res = await withRetry<AskRes>("Your request", () =>
        api<AskRes>(`/api/interviews/${id}/turns/${t.id}/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ask }) }),
      );
      busy.current = false;
      if (!res || finished.current) return;
      if (res.kind === "done") return goToReport();
      if (res.kind === "next") {
        setNotice({ kind: "info", text: "Question skipped. Your report will say so." });
        await speak(res.turn);
        return;
      }
      setRepeatNote(ask === "time" ? "You have up to 3 minutes for each answer. Your answer starts again now." : ask === "ai" ? "You're talking to an AI, and this is practice. Your answer starts again now." : "Here's the question in simpler words. Your answer starts again after it.");
      await speak(res.turn, ask === "rephrase" ? "simpler" : ask === "ai" ? "ai" : "time");
    },
    [goToReport, id, speak, withRetry],
  );
  useEffect(() => {
    askRef.current = (k) => void askQuestion(k);
  }, [askQuestion]);

  const turnOnLanguage = async () => {
    if (!offer || adding) return;
    setAdding(true);
    const r = await api<{ languages: string[] }>(`/api/interviews/${id}/languages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ add: offer.code }) });
    setAdding(false);
    if (finished.current) return;
    if (!r.ok) return setNotice({ kind: "warn", text: r.error });
    setLanguages(r.data.languages);
    setOffer(null);
    setNotice({ kind: "info", text: `${offer.name} is on. Give your answer again in ${offer.name}, English or both. The interviewer keeps speaking English.` });
    // Already recording: start over so the live transcript understands the new language too
    if (rec.current && !busy.current) {
      rec.current.cancel();
      rec.current = null;
      await listen();
    }
  };

  // Start (or resume after the gate)
  const begin = useCallback(async () => {
    if (!props.initialTurn) {
      setFatal("This interview has no questions yet. Go back and start a new one.");
      setPhase("error");
      return;
    }
    if (props.lastAnswered) {
      setFatal("This interview can't continue from here. Your answers are saved.");
      setPhase("error");
      return;
    }
    await speak(props.initialTurn);
  }, [props.initialTurn, props.lastAnswered, speak]);

  useEffect(() => {
    if (isAudioUnlocked() && (typedMode || currentMic())) {
      startCamera();
      begin();
    } else setPhase("gate");
    return () => {
      stopCamera();
      clearTimer();
      rec.current?.cancel();
      meter.current?.stop();
      player.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const endInterview = async () => {
    setConfirmEnd(false);
    if (phase === "listening") {
      await submit({ endAfter: true });
      return;
    }
    player.current?.stop();
    finished.current = true;
    setPhase("ending");
    await api(`/api/interviews/${id}/end`, { method: "POST" });
    goToReport();
  };

  const qNum = (turn?.mainIndex ?? 0) + 1;
  const warn = phase === "listening" && elapsed >= limit - WARN_BEFORE_SEC;
  const remaining = Math.max(0, limit - elapsed);
  const addTime = () => {
    extensions.current += 1;
    limitRef.current += EXTRA_TIME_SEC;
    setLimit(limitRef.current);
  };

  if (phase === "gate") {
    return (
      <main className="page narrow" style={{ paddingTop: "12vh" }}>
        <div className="card stack" style={{ textAlign: "center", alignItems: "center" }}>
          <div className="orb" />
          <h1>Ready when you are</h1>
          <p className="muted">The interviewer will speak first. Make sure your sound is on.</p>
          <button
            className="btn btn-filled btn-lg"
            onClick={async () => {
              await unlockAudio();
              const m = typedMode ? { ok: true as const } : await getMic();
              if (!m.ok) {
                setFatal("We can't reach your microphone. Allow microphone access for this site, then reload the page.");
                setPhase("error");
                return;
              }
              setPhase("loading");
              startCamera();
              begin();
            }}
          >
            <Icon name="play" />
            Begin
          </button>
        </div>
      </main>
    );
  }

  if (phase === "failed") {
    return (
      <main className="page narrow" style={{ paddingTop: "10vh" }}>
        <div className="card stack">
          <h1>The interview couldn&apos;t continue</h1>
          <Banner kind="error">
            {refunded ? (
              <>The AI service failed twice in a row, so we stopped and saved this interview as <strong>failed</strong>, with the answers captured so far. A failed interview doesn&apos;t count toward your daily limit.</>
            ) : (
              <>The connection was lost, so this interview <strong>ended early</strong>. The answers you already gave are saved, and you&apos;ll get a report on them. It counts toward your daily limit.</>
            )}
          </Banner>
          <div className="row">
            <a className="btn btn-filled" href="/setup">
              Start a new interview
            </a>
            <a className="btn btn-text" href={`/interviews/${id}`}>
              See what was saved
            </a>
          </div>
        </div>
      </main>
    );
  }

  if (phase === "error") {
    return (
      <main className="page narrow" style={{ paddingTop: "10vh" }}>
        <div className="card stack">
          <h1>Something went wrong</h1>
          <Banner kind="error">{fatal}</Banner>
          <div className="row">
            <a className="btn btn-filled" href={`/interviews/${id}`}>
              Open this interview
            </a>
            <a className="btn btn-text" href="/history">
              History
            </a>
          </div>
        </div>
      </main>
    );
  }

  const status =
    phase === "speaking"
      ? { title: "Interviewer is speaking", sub: "Listen to the question" }
      : phase === "listening"
        ? { title: "Listening to you", sub: settings.focusMode ? "Take your time." : `You are speaking, ${formatDuration(elapsed)} so far` }
        : phase === "processing"
          ? { title: "Interviewer is thinking", sub: "One moment…" }
          : phase === "ending"
            ? { title: "Wrapping up", sub: "Saving your answers…" }
            : { title: "Getting ready", sub: turn && turn.order > 0 ? "Loading the question…" : "Loading the first question…" };

  const step = turn?.kind === "followup" ? (turn.followupNumber ?? 1) : 0;

  return (
    <main className="page narrow" style={{ paddingTop: 20 }} data-no-reveal>
      <div className="row" style={{ marginBottom: 14 }}>
        <div className="qstep">
          <span className="qstep-label">
            Question {qNum} of {numQuestions}
            {turn?.kind === "followup" ? <span className="qstep-part"> · {turn.followupNumber === 2 ? "Second follow-up" : "Follow-up"}</span> : null}
          </span>
          {/* Each question is a pair: the question, then its follow-up. A second follow-up adds a step when it comes up. */}
          <span className="qstep-track" aria-hidden="true">
            {Array.from({ length: numQuestions }, (_, q) => (
              <span key={q} className="qstep-q">
                {Array.from({ length: q === turn?.mainIndex && step === 2 ? 3 : 2 }, (_, j) => {
                  const at = turn ? q - turn.mainIndex || j - step : 1; // before, at or after the current step
                  return <i key={j} className={at < 0 ? "done" : at === 0 ? "now" : ""} />;
                })}
              </span>
            ))}
          </span>
        </div>
        {props.targetRole ? <span className="chip">{props.targetRole}</span> : null}
        {languages.length ? <span className="chip">English + {languages.map(languageName).join(" + ")}</span> : null}
        <span className="spacer" />
        <button className="btn btn-danger-text btn-sm" onClick={() => setConfirmEnd(true)} disabled={phase === "processing" || phase === "ending" || phase === "loading"}>
          End interview
        </button>
      </div>

      <div className="stack">
        <section className="card stack">
          <div className="orb-wrap" style={cam === "on" ? { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 24 } : undefined}>
            <div
              className={`orb ${phase === "speaking" ? "speaking" : phase === "listening" ? "listening" : phase === "processing" || phase === "ending" || phase === "loading" ? "thinking" : ""}`}
              style={{ ["--lvl" as string]: phase === "speaking" ? level : 0 }}
            />
            {cam === "on" ? (
              <div className="selfview">
                <video ref={videoRef} muted playsInline autoPlay aria-label="Your camera (not recorded)" />
                <span className="sv-label">You · not recorded</span>
              </div>
            ) : null}
          </div>
          {settings.cameraSelfView && cam !== "off" ? (
            <div className="row" style={{ justifyContent: "center" }}>
              {cam === "error" ? (
                <span className="muted small">Your camera isn&apos;t available, so self-view is off. The interview continues normally.</span>
              ) : (
                <button type="button" className="btn btn-text btn-sm" onClick={() => setCam(cam === "on" ? "hidden" : "on")} aria-pressed={cam === "on"}>
                  <Icon name="camera" size={18} />
                  {cam === "on" ? "Hide camera" : "Show camera"}
                </button>
              )}
            </div>
          ) : null}
          <div style={{ textAlign: "center" }}>
            <p style={{ fontSize: 18, fontWeight: 650 }}>{status.title}</p>
            <p className={`muted ${phase === "listening" ? "timer" : ""}`} aria-hidden={phase === "listening" ? true : undefined}>
              {status.sub}
            </p>
          </div>
          {turn?.toneNote ? (
            <p className="tone-note" style={{ textAlign: "center" }}>
              <span className="tn-label">Interviewer:</span> {turn.toneNote}
            </p>
          ) : null}
          {turn?.kind === "followup" ? (
            <div className="followup-context">
              <span className="fc-label">Follow-up on your answer to:</span>
              {turn.parentText ? <span className="fc-parent">{turn.parentText}</span> : null}
            </div>
          ) : null}
          {turn ? <h1 className="question-text" style={{ textAlign: "center" }}>{turn.text}</h1> : <div className="progress"><i /></div>}
          {turn?.simplerText && turn.simplerText !== turn.text ? (
            <p style={{ textAlign: "center" }}>
              <span className="muted">In simpler words:</span> {turn.simplerText}
            </p>
          ) : null}
          {turn && props.structures[turn.mainIndex] ? <StructureHint key={turn.mainIndex} id={props.structures[turn.mainIndex]} followup={turn.kind === "followup"} /> : null}
          {/* One short announcement per phase change, so screen readers aren't interrupted by the ticking timer (WCAG 4.1.3). */}
          <p className="sr-only" role="status" aria-live="polite">
            {phase === "speaking" && turn ? `${turn.toneNote ? `${turn.toneNote} ` : ""}${turn.kind === "followup" ? `Question ${qNum} of ${numQuestions}, follow-up on your answer: ${turn.text}` : `Question ${qNum} of ${numQuestions}: ${turn.text}`}${turn.simplerText ? ` In simpler words: ${turn.simplerText}` : ""}` : phase === "listening" ? "Listening. Answer, then select Done answering." : status.title}
          </p>
        </section>

        {notice ? (
          <Banner kind={notice.kind}>
            <div className="row" style={{ gap: 10 }}>
              <span>{notice.text}</span>
              {offer && (phase === "speaking" || phase === "listening") ? (
                <button type="button" className="btn btn-tonal btn-sm" onClick={turnOnLanguage} disabled={adding}>
                  Turn on {offer.name} for this interview
                </button>
              ) : null}
            </div>
          </Banner>
        ) : null}
        {warn ? (
          <Banner kind="warn">
            <div className="row" style={{ gap: 10 }}>
              <span>
                <strong>Less than 30 seconds left</strong> <span aria-hidden="true">({Math.ceil(remaining)}s)</span>. {settings.extraTimeButton ? "Wrap up, or add more time." : `Start wrapping up. The answer is submitted automatically at ${formatDuration(limit)}.`}
              </span>
              {settings.extraTimeButton ? (
                <button type="button" className="btn btn-tonal btn-sm" onClick={addTime}>
                  +2 minutes
                </button>
              ) : null}
            </div>
          </Banner>
        ) : null}

        {typedMode ? (
          <section className="card stack" aria-labelledby="typed-h">
            <div className="row">
              <h2 id="typed-h" style={{ fontSize: 17 }}>Your answer</h2>
              <span className="spacer" />
              {canSkipAudio(typedMode, phase) ? (
                <button type="button" className="btn btn-tonal btn-sm" onClick={skipAudio} disabled={skipping}>
                  {skipping ? "Skipping…" : "Skip audio"}
                </button>
              ) : null}
            </div>
            <p className="muted small" style={{ margin: 0 }}>Test account: type your answer instead of speaking, then select Done answering.</p>
            <label htmlFor="typed-answer" className="sr-only">Your answer</label>
            <textarea
              ref={typedBox}
              id="typed-answer"
              className="typed-answer"
              rows={6}
              maxLength={6000}
              value={typedText}
              disabled={phase !== "listening"}
              placeholder={phase === "listening" ? "Type your answer here…" : "You can type when the interviewer has finished speaking, or select Skip audio."}
              onChange={(e) => {
                if (firstKeyAt.current === null) firstKeyAt.current = performance.now();
                setTypedText(e.target.value);
              }}
            />
          </section>
        ) : (
        <section className="card stack" aria-labelledby="lt">
          <div className="row">
            <h2 id="lt" style={{ fontSize: 17 }}>Live transcript</h2>
            <span className="spacer" />
            <button className="btn btn-text btn-sm" onClick={() => setHideTranscript((h) => !h)} aria-pressed={hideTranscript}>
              <Icon name={hideTranscript ? "visibility" : "visibilityOff"} size={18} />
              {hideTranscript ? "Show" : "Hide"}
            </button>
          </div>
          {!hideTranscript ? (
            <div className="transcript-box" ref={transcriptRef} dir="auto">
              {phase === "listening" || finalText || interim ? (
                finalText || interim ? (
                  <>
                    {finalText} <span className="interim">{interim}</span>
                  </>
                ) : (
                  <span className="muted">Start speaking whenever you&apos;re ready…</span>
                )
              ) : (
                <span className="muted">Your words will appear here while you answer.</span>
              )}
            </div>
          ) : (
            <p className="muted small">Transcript hidden. You&apos;re still being recorded.</p>
          )}
          {liveNote && phase === "listening" ? <p className="muted small">{liveNote}</p> : null}
        </section>
        )}

        {repeatNote && (phase === "speaking" || phase === "listening") ? (
          <p className="muted small" role="status" style={{ textAlign: "center", margin: 0 }}>{repeatNote}</p>
        ) : null}
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn btn-tonal btn-lg" onClick={repeatQuestion} disabled={phase !== "listening"}>
            <Icon name="replay" />
            Repeat question
          </button>
          <button className="btn btn-filled btn-lg" onClick={() => submit()} disabled={phase !== "listening"} style={{ minWidth: 240 }}>
            {phase === "processing" ? <span className="spinner" /> : <Icon name="check" />}
            Done answering
          </button>
        </div>
        <div className="tips muted small">
          <p>
            Pausing never ends your turn. An answer can run 3 minutes{settings.extraTimeButton ? ", and you can add more time when it's running out" : ""}.
          </p>
          <details>
            <summary>More tips</summary>
            <p>{typedMode ? "Type" : "Say"} one of these at the start of your answer:</p>
            <ul>
              <li>&ldquo;Could you repeat that?&rdquo; to hear the question again</li>
              <li>&ldquo;What do you mean?&rdquo; to get it in simpler words</li>
              <li>&ldquo;How long do I have?&rdquo; to hear the time limit</li>
              <li>&ldquo;Skip this question&rdquo; to move on</li>
            </ul>
          </details>
        </div>
      </div>

      <ConfirmDialog
        open={confirmEnd}
        title="End the interview now?"
        confirmLabel="End interview"
        danger
        onCancel={() => setConfirmEnd(false)}
        onConfirm={endInterview}
      >
        {phase === "listening"
          ? "The answer you're giving now will be saved, and you'll get a report on the answers you've given."
          : "You'll get a report on the answers you've given so far."}
      </ConfirmDialog>
    </main>
  );
}
