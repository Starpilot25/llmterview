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
| Interview | Spoken and on-screen questions, up to 2 follow-ups per question that refer to what you said (only when the answer leads to one; the team can change this), live transcript (hideable), "who's talking" indicator, no scores. Only Done answering ends a turn (warning at 2:30, auto-submit at 3:00). End interview at any time. With **Answer structure hints and grade** on (the default), a **Show suggested structure** button under each question, on screen only. |
| Report | Top 3 fixes, then for each answer (follow-ups under the answer they follow), a note with a quote checked against the transcript, and a player that marks speech, fillers, long silences and rambling on a timeline, with a **Measures** button for the four values. Also an Answer length chart, a transcript box under each player, a rating 1–5 with an optional comment, and a more options menu with Delete. Each answer gets a recommended structure (STAR, STAR + Learning or SOAR) with its reason and steps. With grading on, the report also shows a structure score (the average of the answers graded) and marks each part clear, partial or missing. Older reports show no structure. |
| History | All your interviews, newest first; open for report, transcript and audio; delete with confirmation. **Extras:** progress chart (with a structure score strip when grading was on), and side-by-side replay of each question and your answer. |
| Team view | (Team/Instructor only) Summary tiles, every interview including failed and user-deleted ones, transcript, audio, report, rating and full **AI call logs** (step, prompt version, model, input, output, time, cost, error), export as JSON (no audio) or CSV. **Interview rules** sets how everyone's new interviews run and marks what departs from the spec. |
| Help | How it works, measure definitions, privacy, troubleshooting. |
| Settings | **General:** default length and role, preferred microphone. **Advanced:** "+2 minutes" when time runs out, camera self-view (never recorded), focus mode, and "Answer structure hints and grade" (on by default). **Account:** your details, the recording notice, sign out. |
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

## AI grader sign-in

Project Rank's AI reviewer can't use Google sign-in or a microphone, so it signs in at **[/grader](https://llmterview.onrender.com/grader)** with the class key. The key is the server setting `GRADER_KEY`, which is never in the repo or the page. That signs it in as the test account **AI Grader**: an ordinary user, no Team view, and no daily limit. For that account only, the interview has a text box, so it can type its answers instead of speaking, and a **Skip audio** button, so it doesn't have to wait for each question to be read out. Everything after that works the same as for a real user: follow-ups, the report, History and Delete. See DECISIONS.md #89 and #92.

## Where we changed the spec, and why

The spec is open to challenge. These are the places we departed from it, or settled something it left open, because the original didn't make sense, contradicted itself, or conflicted with the homework. `SPEC_ISSUES.md` is the full critique, and `DECISIONS.md` has the reasoning for every item (numbers in brackets) and starts with the complete list of deviations (DEV-1 to DEV-19).

- **Phones are supported** although the spec says laptop or desktop, because the homework grades "usable on a phone" [9].
- **A 3:00 answer limit with a warning, submitted automatically.** I2 ("only Done ends a turn") and I6 ("ends at 3:00") contradict each other. An optional "+2 minutes" button meets WCAG 2.2.1 Timing Adjustable [4, 31, 32].
- **None to two follow-ups per question**, asked only when the answer leads to one. I3 asks for 1 or 2 every time, but a complete answer doesn't need one and a forced one feels like filler. The team can change it on the Interview rules page [73, 85].
- **"Answer" in the report means a main question plus its follow-up**, because F2–F4 never define it [3].
- **The 3 fixes come first**, as the spec's mock-up shows twice, although F4 says the report "ends with" them [23].
- **The daily limit uses the user's own local day.** Failed interviews don't count (as the spec says), ended-early and deleted ones do, and time-zone or self-fail tricks can't reset it [1, 5, 11, 49, 52, 64].
- **Spoken lead-ins and a repeat request.** Testers couldn't tell a follow-up from a new question, and couldn't ask to hear a question again [42, 43].
- **The interviewer responds to tone, hate, threats, self-harm and nonsense** with fixed calm lines before its next question, and ends the interview after repeated insults or three nonsense or silent answers in a row. This goes beyond F1 ("no feedback during the interview") and I7, because a real interviewer would react and an unattended interview shouldn't run forever. The team can turn these off, except for threats and self-harm [48, 55–58, 73].
- **"Hmm", "eh" and "er" count as fillers too**, because they're the same habit as "um" and "uh" [71].
- **Answer structure hints and a structure grade**, on by default. The hint appears only when pressed and never comments on an answer [87, 90].
- **Prompt-injection defenses and checks on everything the AI says**, which the spec doesn't mention [44, 60–63].
- **Hosting on Render** instead of Vercel, by the owners' choice [40].
- **A test sign-in for the AI grader** with typed answers, required by the course [89].

## Development

```bash
npm install
npm run dev          # needs .env.local; see SETUP.md
npm test             # unit tests for measures and time zones
npm run typecheck
npm run build
```
