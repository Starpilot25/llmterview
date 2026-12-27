"use client";
// A recording with what happened in it drawn over it, and a transcript that follows along.
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { NO_SPACES } from "@/lib/languages";
import { formatDuration, lengthMax } from "@/lib/measures";
import { buildTimeline, findWords, sentences, type Span, type Timeline } from "@/lib/timeline";
import type { ViewTurn, ViewWord } from "@/lib/turnPrivacy";
import type { TurnMeasures } from "@/lib/types";
import { MeasuresPopover } from "./MeasuresPopover";

let current: HTMLAudioElement | null = null; // only one recording plays at a time on the page
let latest: object | null = null; // the last one asked for, in case two are loading

/** An instant of silence. Safari only lets an audio element play later if it first played during the click. */
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

/** Plays one recording. It's downloaded whole on first play, because the browser can't jump around in a stream. */
export function useClip(src: string) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const wanted = useRef(0); // where to start, if the user picked a spot before it loaded
  const [state, setState] = useState<"idle" | "loading" | "playing" | "failed">("idle");
  const [time, setTime] = useState(0);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      const a = audio.current;
      audio.current = null;
      if (!a) return;
      a.pause();
      if (current === a) current = null;
      URL.revokeObjectURL(a.src);
    };
  }, []);

  useEffect(() => {
    if (state !== "playing") return;
    let frame = requestAnimationFrame(function tick() {
      if (audio.current) setTime(audio.current.currentTime);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [state]);

  const toggle = async () => {
    if (state === "loading") return;
    if (state === "playing") return audio.current?.pause();
    const me = (latest = {});
    try {
      if (!audio.current) {
        setState("loading");
        const a = new Audio(SILENCE);
        a.play().catch(() => {});
        const res = await fetch(src);
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        if (gone.current) return;
        a.src = URL.createObjectURL(blob);
        a.addEventListener("playing", () => setState("playing"));
        a.addEventListener("pause", () => setState("idle"));
        a.addEventListener("ended", () => { wanted.current = 0; a.currentTime = 0; setTime(0); });
        a.addEventListener("error", () => {
          URL.revokeObjectURL(a.src);
          if (audio.current === a) audio.current = null; // so trying again downloads it again
          if (!gone.current) setState("failed");
        });
        audio.current = a;
        a.currentTime = wanted.current;
      }
      if (latest !== me) return setState("idle"); // another one was started while this loaded
      const a = audio.current;
      if (current !== a) current?.pause();
      current = a;
      await a.play();
    } catch (e) {
      // Pausing before it started, or a browser that wants another click, isn't a failure
      if (!gone.current) setState(["AbortError", "NotAllowedError"].includes((e as Error).name) ? "idle" : "failed");
    }
  };
  const seek = (sec: number) => {
    wanted.current = sec;
    if (audio.current) audio.current.currentTime = sec;
    setTime(sec);
  };
  return { state, time, toggle, seek };
}

const at = (sec: number, scale: number) => `${(Math.min(sec, scale) / scale) * 100}%`;
const place = (s: Span, scale: number): CSSProperties => ({ left: at(s.start, scale), width: `${((s.end - s.start) / scale) * 100}%` });

const Marks = memo(function Marks({ tl }: { tl: Timeline }) {
  const S = tl.scaleSec;
  return (
    <>
      <span className="tl-recorded" style={{ width: at(tl.recordedSec, S) }} />
      {tl.maxAt !== null ? <span className="tl-over" style={place({ start: tl.maxAt, end: tl.recordedSec }, S)} /> : null}
      {tl.silences.map((s) => <span key={`s${s.start}`} className="tl-silence" style={place(s, S)} />)}
      {tl.speech.map((s) => <span key={`w${s.start}`} className="tl-speech" style={place(s, S)} />)}
      {tl.fillers.map((s) => <span key={`f${s.start}`} className="tl-filler" style={place(s, S)} />)}
      {tl.rambling ? <span className="tl-rambling" style={place(tl.rambling, S)} /> : null}
      {tl.minAt !== null ? <span className="tl-limit" style={{ left: at(tl.minAt, S) }} /> : null}
      {tl.maxAt !== null ? <span className="tl-limit" style={{ left: at(tl.maxAt, S) }} /> : null}
    </>
  );
});

/** What's at this moment, for the pointer. Fillers are thin, so being close is enough. */
function whatsAt(tl: Timeline, sec: number): string | null {
  const near = tl.scaleSec * 0.008;
  const f = tl.fillers.find((x) => sec >= x.start - near && sec <= x.end + near);
  if (f) return `“${f.name}”`;
  const s = tl.silences.find((x) => sec >= x.start && sec <= x.end);
  if (s) return `${Math.round(s.end - s.start)} s of silence`;
  if (tl.rambling && sec >= tl.rambling.start && sec <= tl.rambling.end) return "Rambling";
  return null;
}

function describe(tl: Timeline): string {
  const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");
  const silences = tl.silences.map((s) => `${Math.round(s.end - s.start)} seconds at ${formatDuration(s.start)}`).join(", ");
  return [
    count(tl.fillers.length, "filler word", "filler words"),
    silences ? `long silences: ${silences}` : "",
    tl.rambling ? `rambling from ${formatDuration(tl.rambling.start)} to ${formatDuration(tl.rambling.end)}` : "",
  ].filter(Boolean).join("; ") || "nothing marked";
}

/** How far the transcript's fade reaches, in pixels: about a line and a half. */
const FADE = 40;

export function Transcript({ words, text, time, playing, started, quote, rambling }: { words: ViewWord[]; text: string; time: number; playing: boolean; started: boolean; quote: [number, number] | null; rambling: [number, number] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => {
    const kind = (k: number) => `${quote && k >= quote[0] && k <= quote[1] ? "q" : ""}${rambling && k >= rambling[0] && k <= rambling[1] ? "r" : ""}`;
    return sentences(words).map(([a, b]) => {
      const runs: { kind: string; text: string }[] = [];
      for (let k = a; k <= b; k++) {
        const w = words[k].w;
        const next = words[k + 1]?.w;
        const gap = !next || (NO_SPACES.test(w) && NO_SPACES.test(next)) ? "" : " ";
        const last = runs[runs.length - 1];
        // The space belongs to the highlight only when the highlight goes on
        if (last?.kind === kind(k)) last.text += w;
        else runs.push({ kind: kind(k), text: w });
        if (gap) {
          if (k < b && kind(k + 1) === kind(k)) runs[runs.length - 1].text += gap;
          else runs.push({ kind: "", text: gap });
        }
      }
      return { start: words[a].start, end: words[b].end, runs };
    });
  }, [words, quote, rambling]);
  const active = started ? parts.findLastIndex((p) => p.start <= time) : -1;

  // Keeps the spoken line in the middle. It moves through a sentence with the voice, since one can be taller than the box.
  useEffect(() => {
    const el = box.current?.children[active] as HTMLElement | undefined;
    if (!box.current || !el) return; // paused, the time only changes when the user picks a new spot
    const { start, end } = parts[active];
    const done = Math.min(1, (time - start) / Math.max(0.1, end - start));
    box.current.scrollTop = el.offsetTop + done * el.offsetHeight - box.current.clientHeight / 2;
  }, [active, time, parts]);

  // The text fades out toward an edge only while there's more of it past that edge.
  const fade = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.style.setProperty("--above", `${Math.min(FADE, Math.max(0, el.scrollTop))}px`);
    el.style.setProperty("--below", `${Math.min(FADE, Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop))}px`);
  }, []);
  useEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(fade); // also runs when a closed answer is opened
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [fade]);

  return (
    <div className="tx-box">
      <div ref={box} className={`tx${playing ? " following" : ""}`} onScroll={fade} tabIndex={0} role="region" aria-label="Transcript of this answer" dir="auto">
        {parts.length
          ? parts.map((p, k) => (
              <span key={k} className={k === active ? "now" : undefined}>
                {p.runs.map((r, j) => (r.kind ? <mark key={j} className={r.kind.includes("q") ? (r.kind.includes("r") ? "tx-q tx-r" : "tx-q") : "tx-r"}>{r.text}</mark> : r.text))}
              </span>
            ))
          : text}
      </div>
    </div>
  );
}

export function AnswerPlayer({ turn: t, src, label, measures, quote, hasMin, countHesitations, children }: {
  turn: ViewTurn;
  src: string | null; // null when there is no recording, only words
  label: string;
  measures: TurnMeasures | null;
  quote: string | null;
  hasMin: boolean;
  countHesitations: boolean;
  children?: ReactNode;
}) {
  const clip = useClip(src ?? "");
  const marks = useId();
  const tl = useMemo(() => buildTimeline(t, { hasMin, countHesitations, measures }), [t, hasMin, countHesitations, measures]);
  const quoted = useMemo(() => findWords(quote, t.words), [quote, t.words]);
  const rambled = useMemo(() => (measures?.rambling ? findWords(measures.ramblingQuote, t.words) : null), [measures, t.words]);
  const [tip, setTip] = useState<{ sec: number; text: string } | null>(null);
  const playing = clip.state === "playing";
  const time = Math.min(clip.time, tl.recordedSec);
  const S = tl.scaleSec;
  const hover = useCallback((e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sec = ((e.clientX - r.left) / r.width) * S;
    const text = whatsAt(tl, sec);
    setTip(text ? { sec, text } : null);
  }, [S, tl]);
  const clock = `${formatDuration(time)} / ${formatDuration(tl.recordedSec)}`;

  return (
    <div className="ap">
      <div className={`ap-panel${src ? "" : " no-audio"}`}>
        {src ? (
          <button type="button" className="btn btn-text btn-icon ap-play" onClick={clip.toggle} aria-label={`${playing ? "Pause" : "Play"} ${label}`}>
            {clip.state === "loading" ? <span className="spinner" style={{ width: 20, height: 20 }} /> : <Icon name={playing ? "pause" : "play"} size={28} />}
          </button>
        ) : null}
        {t.words.length ? (
          <div className="tl-wrap">
            <p id={marks} className="sr-only">Marked in this recording: {describe(tl)}.</p>
            <div className="tl" onPointerMove={hover} onPointerLeave={() => setTip(null)}>
              <Marks tl={tl} />
              <span className="tl-head" style={{ left: at(time, S) }} />
              {src ? (
                <input
                  type="range" className="tl-seek" min={0} max={S} step={0.1} value={time}
                  aria-label={`Position in ${label}`} aria-valuetext={clock} aria-describedby={marks}
                  onChange={(e) => clip.seek(Math.min(Number(e.target.value), tl.recordedSec))}
                  onKeyDown={(e) => {
                    const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0;
                    if (!by) return;
                    e.preventDefault();
                    clip.seek(Math.max(0, Math.min(time + by, tl.recordedSec)));
                  }}
                />
              ) : null}
              {tip ? <span className="tl-tip" style={{ left: `clamp(48px, ${at(tip.sec, S)}, calc(100% - 48px))` }}>{tip.text}</span> : null}
            </div>
            {tl.minAt !== null || tl.maxAt !== null ? (
              <div className="tl-ticks" aria-hidden="true">
                {tl.minAt !== null ? <span style={{ left: `min(${at(tl.minAt, S)}, calc(100% - 28px))` }}>min 0:30</span> : null}
                {tl.maxAt !== null ? <span style={{ left: `min(${at(tl.maxAt, S)}, calc(100% - 28px))` }}>max {formatDuration(lengthMax(t.limitSec))}</span> : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="ap-stats">
          <span><span className="ap-clock">{clock}</span>{tl.wordsPerMin !== null ? ` · ${tl.wordsPerMin} words/min` : null}</span>
          {measures ? <MeasuresPopover measures={measures} hasMin={hasMin} typed={!!t.typed} label={label} /> : null}
          {children}
          {clip.state === "failed" ? <span role="alert" style={{ color: "var(--error)" }}>Couldn&apos;t play this recording. Try again.</span> : null}
        </div>
      </div>
      {t.words.length ? (
        <div className="tl-legend">
          <span><i className="speech" />Speaking</span>
          {tl.fillers.length ? <span><i className="filler" />Filler word</span> : null}
          {tl.silences.length ? <span><i className="silence" />Long silence</span> : null}
          {tl.rambling ? <span><i className="rambling" />Rambling</span> : null}
          {quoted ? <span><i className="quoted" />Quoted in the feedback</span> : null}
        </div>
      ) : null}
      <Transcript words={t.words} text={t.answerTranscript ?? ""} time={time} playing={playing} started={playing || time > 0} quote={quoted} rambling={rambled} />
    </div>
  );
}

/** The interviewer's own voice asking a question. */
export function QuestionAudio({ src, label }: { src: string; label: string }) {
  const clip = useClip(src);
  const playing = clip.state === "playing";
  return (
    <button type="button" className={`ab ${playing ? "on" : ""}`} onClick={clip.toggle} aria-label={`${playing ? "Pause" : "Hear"} ${label}`} title={clip.state === "failed" ? "Couldn't play. Try again." : undefined}>
      {clip.state === "loading" ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <Icon name={clip.state === "failed" ? "error" : playing ? "pause" : "volume"} size={20} />}
    </button>
  );
}
