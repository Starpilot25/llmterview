<p align="center"><img src="public/llmterview-logo.jpg" alt="LLMterview" width="560"></p>

# LLMterview

Practice a behavioral interview by voice, then get a specific feedback report.

A signed-in user picks an optional target role and a length (3 or 5 questions), checks their microphone, and answers an AI interviewer out loud. The interviewer asks a follow-up about something specific they said. Within about a minute they get a report that starts with their **top 3 things to fix**. Each answer then gets a note with a quote and a player that marks its **filler words, long silences, rambling and length** on a timeline. Every interview is saved with its audio, so the user can come back to it, and the team can evaluate the product offline.

Built from `AI_Interview_Simulator_v1_Spec.md` for the class project.

- **`SETUP.md`**: how to create the accounts and deploy.
- **`DECISIONS.md`**: how undefined or contradictory parts of the spec were resolved.
- **`SPEC_ISSUES.md`**: problems found in the spec (homework deliverable).
- **`TESTING.md`**: unit tests, the evaluation suite, prompt-injection defenses, manual drills and peer testing.
- **`RESEARCH.md`**: what users criticize about AI interviewers, and what LLMterview changed because of it.

## Features

| Area | What you get |
|---|---|
| Sign-in | Google only, server-side OAuth. The first visit shows the recording notice, which must be accepted. |
| Setup | Optional target role, Short (3) or Standard (5), a live microphone level check ("We can hear you"), microphone picker, interviews left today with the reset time, browser support check. |
| Interview | Spoken and on-screen questions, 1 or 2 follow-ups per question that refer to what you said (the second only when the answer leads to it), live transcript (hideable), "who's talking" indicator, no scores. Only Done answering ends a turn (warning at 2:30, auto-submit at 3:00). End interview at any time. With **Answer structure hints and grade** on (off by default), a **Show suggested structure** button under each question, on screen only. |
| Report | Top 3 fixes, then for each answer (follow-ups under the answer they follow), a note with a quote checked against the transcript, and a player that marks speech, fillers, long silences and rambling on a timeline. Also an Answer length chart, a transcript box under each player, a rating 1–5 with an optional comment, and a more options menu with Delete. Each answer gets a recommended structure (STAR, STAR + Learning or SOAR) with its reason and steps. With grading on, the report also shows a structure score (the average of the answers graded) and marks each part clear, partial or missing. Older reports show no structure. |
| History | All your interviews, newest first; open for report, transcript and audio; delete with confirmation. **Extras:** progress chart (with a structure score strip when grading was on), and side-by-side replay of each question and your answer. |
| Team view | (Team/Instructor only) Summary tiles, every interview including failed and user-deleted ones, transcript, audio, report, rating and full **AI call logs** (step, prompt version, model, input, output, time, cost, error), export as JSON (no audio) or CSV. **Interview rules** sets how everyone's new interviews run and marks what departs from the spec. |
| Help | How it works, measure definitions, privacy, troubleshooting. |
| Settings | **General:** default length and role, preferred microphone. **Advanced:** "+2 minutes" when time runs out, camera self-view (never recorded), focus mode, and "Answer structure hints and grade" (off by default, since it goes beyond the spec). **Account:** your details, the recording notice, sign out. |
| Look | Material Design 3 structure with solid cards and Liquid Glass controls, bars and menus, floating-label text fields, native system fonts, automatic dark mode, responsive down to phones. Checked against WCAG 2.2 AA. |

## Architecture

```
Browser (Next.js client)                     Server (Next.js route handlers on Render)
  Setup: getUserMedia + level meter    ───▶  /api/interviews        cap check (transaction) → Claude Haiku writes questions
  Interview: plays question MP3        ◀───  /api/.../audio         Deepgram Aura-2 TTS, stored in Cloud Storage
  records answer (MediaRecorder)       ───▶  /api/.../answer        store audio → Deepgram Nova-3 (filler_words, word times)
  live transcript ──WebSocket──▶ Deepgram (30-s token from /live-token; API key stays on server)
                                              → measures → Claude Haiku follow-up
  Report page                          ───▶  /api/.../report        Claude Sonnet analysis → validated → Firestore
Firestore: accounts, interviews (+turns), reports, ratings, aiCalls, config/access
Cloud Storage: audio/<interview>/<turn>-question.mp3 | -answer.webm|m4a   (private; streamed after access check)
```

Every AI call is logged in `aiCalls` with its step, prompt version, model, input, output, response time, estimated cost and any error.

## Acceptance checks (spec) and how they're met

| # | Check | How |
|---|---|---|
| 1 | Signed out, open /setup or /history | Server layout redirects to sign-in before rendering anything. |
| 2 | First sign-in | Account created with `noticeAcceptedAt: null`, and every app page redirects to /welcome until it's accepted. |
| 3 | 15 s silence mid-answer | Nothing but Done answering (or 3:00) ends a turn. Audio and live transcript keep streaming through silence. |
| 4 | Follow-up refers to a name or number | Follow-up prompt requires picking a specific detail (logged as `refersTo`). |
| 5 | Report within 60 s with notes, quotes, measures, 3 fixes | One Sonnet call (50 s timeout). The output is validated: a note and a verified quote per answer, and exactly 3 fixes. |
| 6 | 5× "um" counts 4–6 | Deepgram `filler_words=true` keeps "um", which is counted by code (unit-tested). |
| 7 | End after one answer | Report covers the answers given. |
| 8 | Sign out/in, reopen | Everything lives in Firestore and Storage. Reports are never overwritten once saved. |
| 9 | 4th interview in a day | Start disabled with local reset time; server enforces it too. |
| 10 | Another user's interview URL | 404 page with no content; audio route checks access too. |
| 11 | Team account | Team view lists all interviews; AI call logs in the more options menu; export downloads. |
| 12 | Blocked microphone | Browser-specific instructions to enable it; Start stays disabled. |
| 13 | Delete | Hidden from the user's History; shown in Team view with "Deleted by user". |
| 14 | Keys in page source or repo | None: no browser SDKs with keys; `npm run scan-secrets`. |

## Development

```bash
npm install
npm run dev          # needs .env.local; see SETUP.md
npm test             # unit tests for measures and time zones
npm run typecheck
npm run build
```
