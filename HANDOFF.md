# Handoff: LLMterview, December 15, 2026

This is for a new Claude session continuing this project. Read it first, then `README.md`, `DECISIONS.md` (#1–48) and `TESTING.md`. Everything below was true at the end of the session on Dec 15, 2026, around 8 PM Eastern.

## What this is

**LLMterview**: a voice mock behavioral-interview web app, built for a class homework (MCON 368, AI). The spec is `AI_Interview_Simulator_v1_Spec.md` and the homework is `instructions.md`; both are in the owner's folder.

- **Live:** https://llmterview.onrender.com
- **Repo:** GitHub `Starpilot25/llmterview` (private), branch `main`. Render auto-deploys every push.
- **Owner's folder:** `C:\Users\yonat\OneDrive\Documents\LLMterview` (Windows, OneDrive). Every repo change has been mirrored there too; keep doing that (see "Working rules").
- **Team (staff) accounts:** yonatanmgoldstein@gmail.com (the owner) and maorninja@outlook.com (Maor, "NightScript"; changed from email@nightscri.pt on Dec 16). maorninja322@gmail.com is Maor's regular test account. They get Team view, no daily limit, the Evaluations page and the Version page.
- **Homework deadline:** first version Wed **Dec 16, 11:59 PM**. The owner said not to worry about it. Submission and the 4 peer reviews are the owner's tasks: Slack #mcon-368-ai (project name, team members, live link) and Canvas.

## Stack

Next.js 16.5 (App Router, React 19, TypeScript) · Firebase Admin only (Firestore + Storage, deny-all client rules, no browser SDK) · Google OAuth code flow verified with `jose`, plus an HS256 session cookie `llmt_session` · Deepgram (Nova-3 for live and pre-recorded transcription, Aura-2 for speech) · Anthropic SDK: `claude-haiku-5-5` (questions, follow-ups, tone), `claude-sonnet-5-5` (report and eval judge).

**Gotcha:** Claude 5.5 models think by default, and thinking counts toward `max_tokens`. `claudeJson` in `lib/server/ai.ts` takes `reasoning: { effort, thinking: "off" | "adaptive" }`. Fast calls use low/off. The report uses medium/adaptive with 16000 tokens. Today's first live failure was exactly this: an empty follow-up at 300 tokens.

## Infrastructure (no secrets here; never put secrets in files or chat)

- **Firebase project `llmterview`:** Blaze plan, Firestore `(default)` in nam5, Storage bucket `llmterview.firebasestorage.app`. Collections: accounts, interviews (+ `turns` subcollection), reports, ratings, aiCalls, config/access, evalRuns.
- **Google OAuth:** in production. Redirect URIs: `https://llmterview.onrender.com/api/auth/callback` and the localhost one. `/privacy` is set as the privacy link.
- **Render:** service `srv-dcgs8r6q1p3s73f9pqlg`, Free instance (sleeps after 15 min idle; the first load takes about a minute), Ohio, Node 22. Env vars: NODE_VERSION, PORT, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_STORAGE_BUCKET, FIREBASE_PRIVATE_KEY, TEAM_EMAILS, APP_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, DEEPGRAM_API_KEY, ANTHROPIC_API_KEY. **The keys exist only on Render**, which is why the evaluation suite runs on the server.
- `SETUP.md` covers the full account setup, Render, and a Linux VPS deployment (systemd, nginx, certbot).

## What happened today (commit by commit)

| Commit | What |
|---|---|
| ae5cf0e | v1: the whole app (setup, interview, report, history, team view, help, settings with General/Advanced/Account tabs, dark mode, progress chart, replay), WCAG 2.2 AA audit fixes |
| 76b9f9f | Public `/privacy` page; Render and VPS docs |
| ade81df | Logo (owner-supplied image): site icon, brand mark, gradient wordmark |
| 5a89380 | **Fix:** empty AI replies (thinking ate `max_tokens`) |
| 9d88c73 | Team-only **Version page** `/team/version`: the running commit, polled every 15 s, to see when Render has deployed |
| 53f5386 | **Follow-ups made obvious** (the owner's live test said a Short interview "felt like 10 questions"): spoken lead-ins, paired progress steps, "Follow-up on your answer to:" plus the original question. Equal-width Length options. |
| fa7305f | **Repeat the question** by voice (a short request in the first 15 s of an answer) or the button · **prompt-injection hardening** (fenced input, output checks, fallback follow-up, duplicate-question guard, team flags) · **evaluation suite** `/team/evals` · **peer-testing questions** in the rating box · `TESTING.md`, `RESEARCH.md` (complaints about AI interviewers, from a Sonnet research subagent) |
| ec22c4c | **Fix:** a single-answer report could fail (fix pointed at a nonexistent answer 2), now prevented in the prompt and repaired in validation · quieter injection handling · eval check fixes · failures shown for saved runs. Live suite: **20/20**. |
| f61e756 | **Tone-aware interviewer** (the owner's request, decisions below) · nonsense handling · coherent spoken intros · Composure card in the report · tone and coherence evals (now 30 cases) |

### Tone-aware interviewer (DECISIONS #48): the owner's choices

- React **at the next turn** (before the next question), never mid-answer.
- Tones: angry, shouting, abusive, nervous, joking, **nonsense** (added in a follow-up message: "address it at the next interval", and "make sure all sentences are coherent").
- Shouting = **volume plus words**: loudness versus the candidate's mic-check level (saved to `sessionStorage` key `llmt-voice-baseline`), with a fallback to earlier answers. Loud but polite is never flagged.
- Abusive: one warning, then the interview ends (`endedForConduct`).
- The report gets a **Composure** card, written by code (`lib/tone.ts` → `composureNotes`).
- The interviewer says fixed lines (`TONE_LINES`), so its own tone can't be steered. `spokenIntro()` in `lib/turnLabels.ts` composes the tone line plus lead-in; every combination is unit-tested for coherence.

## State at handoff

- **Live suite on f61e756: 28/30** (saved under Past runs). All 9 tone cases and the nonsense follow-up passed. The 2 failures were a test bug: the coherence check demanded exactly one sentence, but the follow-ups ("You said X. What happened…?") were natural two-sentence questions. The final commit relaxes that check (follow-up prompt v5) but **was not re-run live. First thing to do: confirm that commit is deployed, then run the suite.**
  - Check the deploy: `/team/version` shows `f61e756`, or `fetch('/api/version')` gives `shortCommit`.
  - Run the suite: Team view → Evaluations → **Run all** (keep the page open; leaving it stops the run). Or call `POST /api/team/evals {id}` for each case id in `lib/evals/cases.ts`, then `POST /api/team/evals/save {startedAt, results}`. The previous session did this from page JavaScript in the built-in browser so as not to take over the owner's tab.
  - If a case fails, read its output before changing anything: the judge or the expectation can be wrong. That has happened twice already.
- Local checks at handoff: `npm run typecheck` clean, `npm test` 24/24, `npm run build` clean, `npm run scan-secrets` clean.

## Open items (not built)

1. Run the 30-case suite on f61e756 (above).
2. Manual drills in `TESTING.md` §4: iPhone Safari, Android Chrome, a screen reader, network drop, tone drill #10. They need a person on a device.
3. A **real voice test of tone**: shouting detection depends on browser auto gain control, which flattens loud speech. Unit tests cover the math; nobody has shouted at it yet.
4. From `RESEARCH.md`, deliberately not built because they change spec behavior. **Ask the owner first:**
   - continue as text-only when the voice fails twice (the spec currently fails the interview)
   - answer meta-questions ("how long do I have?")
   - tell the report which fixes earlier sessions gave
   - soften the delivery measures for non-native speakers
5. Settings ideas the owner asked about but didn't request: pronouns, reference projects.
6. The dark-mode accessibility re-audit from the first session was probably never finished.

## Working rules (from the owner; follow them)

- **Ask when something is undefined or ambiguous; don't assume.** The owner said this at the start and it still applies. Use multiple-choice questions with a recommended option. Record each answer in `DECISIONS.md`.
- Consider whether a subagent on a cheaper model fits a task (for example, Sonnet for web research).
- Design: Material Design with solid content, and Liquid Glass only on controls and floating layers (decision 68), the OS system font, phone support, WCAG 2.2 AA.
- **Secrets:** never read, type or commit keys. The owner pastes secrets into Render themselves. `.env*` and service-account JSON are gitignored. Run `npm run scan-secrets` before every push.
- Terms of service, account settings, permanent deletions and spending need the owner's explicit OK. Running the eval suite costs under $1 per run and has been accepted as part of testing.
- **After each change:** typecheck, `npm test`, build, scan-secrets, commit, push to `main`, then mirror the changed files to the owner's folder. Stage the device copies first, confirm they match the previous commit, then write them back with the expected modification times so an edit of theirs is never overwritten.
- A preview harness for screenshots lives **outside** the repo at `/home/claude/a11y-harness/zz-preview`, with scripts in `/tmp/a11y`. Those paths may not exist in a new session. To use it, copy it into `app/zz-preview`, use a **production** build (`next build && next start -p 3123`; dev mode's strict effects stall the interview screen), and **delete `app/zz-preview` and any generated `AGENTS.md` before committing.**
- Keep replies short and plain. The owner reads them on the go.

## Key files

| Area | Files |
|---|---|
| Interview flow | `lib/server/flow.ts` (`submitAnswer`, `generateFollowup`, `generateReport`, `classifyToneText`, `finish`) |
| Prompts | `lib/prompts.ts` (versions: questions-v7, followup-v18, report-v12, tone-v8) |
| Safety | `lib/safety.ts`, `lib/repeat.ts`, `lib/tone.ts`, `lib/turnLabels.ts` |
| Measures and report | `lib/measures.ts`, `lib/report.ts` |
| Answer structure hints and grade | `lib/structure.ts` |
| Timeline (player marks, silences, pace) | `lib/timeline.ts` |
| Interview screen | `app/(app)/interview/[id]/InterviewClient.tsx`, `lib/client/audio.ts` |
| Report page, rating, more options menu | `app/(app)/interviews/[id]/InterviewDetail.tsx` |
| Answer cards, player, transcript box, length chart | `AnswerCards.tsx`, `AnswerPlayer.tsx`, `LengthChart.tsx`, `report.css` (all in `app/(app)/interviews/[id]/`) |
| Team tools | `components/TeamView.tsx`, `app/(app)/team/evals/*`, `app/(app)/team/version/*`, `lib/server/evals.ts`, `lib/evals/cases.ts` |
| Docs | `README.md`, `SETUP.md`, `DECISIONS.md`, `SPEC_ISSUES.md` (homework deliverable), `TESTING.md`, `RESEARCH.md`, this file |
