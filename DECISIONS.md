# LLMterview: decisions where the spec is silent or contradicts itself

The spec (`AI_Interview_Simulator_v1_Spec.md`) and the homework brief leave some behavior undefined. This file records how LLMterview resolves each one, so reviewers can tell a deliberate choice from a bug. The problems themselves are listed in `SPEC_ISSUES.md`.

## Approved by the project owner before the build

| # | Question | Decision |
|---|---|---|
| 1 | Which "calendar day" does the 3-a-day cap use (A3)? | The **user's own local day**, from the browser's time zone. The limit resets at local midnight, and Setup shows the reset time. |
| 2 | Does "Question 2 of 3" count follow-ups? | **No.** It counts main questions only; a follow-up shows a "Follow-up" label under the same number. |
| 3 | What is an "answer" in the report (F2–F4)? | One entry per **main question**: one note and one quote covering the main answer and its follow-up. The four measures are shown **separately** for the main answer and the follow-up answer, so each timing makes sense. |
| 4 | I2 (only Done ends a turn) vs I6 (turn ends at 3:00) | Warning at **2:30**, and the answer is **submitted automatically at 3:00** (marked "Stopped at 3:00" in the transcript). I6 is read as the one stated exception to I2. |
| 5 | Do ended-early interviews count toward the cap? | **Yes.** Failed ones don't (as the spec says). |
| 6 | 1 or 2 follow-ups (I3)? | **Exactly 1** per main question, so Short is 6 answers and Standard is 10. |
| 7 | Rating comment limits (F5) | Optional, up to **1,000 characters**. The rating can be changed later. |
| 8 | Export format (T2) | **JSON** with everything except audio (accounts, interviews, turns with word timings, reports, ratings, AI call logs), plus a **CSV** of the interview table. |
| 9 | Spec says "laptop or desktop"; homework grades "usable on a phone" | **Phones are supported**: current Chrome, Edge and Safari on desktop and mobile. Layout is responsive, with a bottom navigation bar on phones. |
| — | Stack | Next.js 16 on Vercel, Firebase Firestore and Cloud Storage (server-side Admin SDK only). |
| — | AI services | **Deepgram** Nova-3 for speech-to-text (with `filler_words=true`, because most speech-to-text models delete "um"/"uh", which acceptance check 6 needs) and the live transcript; Deepgram Aura-2 for the interviewer's voice; **Claude Haiku 5.5** for questions and follow-ups (speed, I4); **Claude Sonnet 5.5** for the report (quality). |
| — | Design | Material Design 3 structure and components with Liquid Glass surfaces; **glass wins** where they conflict. Type uses the platform's own system font (SF on Apple, Segoe UI on Windows, Roboto on Android). Dark mode follows the device setting. |
| — | Extras beyond the spec | Dark mode; a Help / How it works page; a **progress chart** in History (filler words per minute and average answer length across interviews); **question/answer replay** side by side in each interview's transcript. |
| — | Team and Instructor accounts | `email@nightscri.pt` and `yonatanmgoldstein@gmail.com`, both entered as **Team** accounts. Nobody said which person is the instructor; the two roles have identical permissions, so this only changes the label. Add the instructor's email to `INSTRUCTOR_EMAILS` or to Firestore `config/access.instructor`. |

## Decided during the build (the spec doesn't cover these)

| # | Situation | Decision | Why |
|---|---|---|---|
| 10 | How is "tab closed / connection lost" detected? | The page sends a heartbeat every 30 s and a beacon when it closes (`pagehide`). An in-progress interview with **no activity for 2 minutes** becomes *ended early*. Reloading the interview page also ends it early. | A server can't see a tab close. 2 minutes is several missed heartbeats, and an answer is capped at 3:00 anyway. |
| 11 | Does deleting an interview give the user a slot back? | **No.** Deleted interviews still count toward the day's cap. | Otherwise Delete would bypass the cap. |
| 12 | End interview while in the middle of an answer | The answer in progress is **saved and included** in the report (the confirm dialog says so). | Nothing the user said is silently thrown away. |
| 13 | End interview before answering anything | No report is produced; the report screen says no answers were recorded. | The spec forbids showing a report that didn't happen. |
| 14 | Report for a *failed* interview | **None.** The page explains the failure and shows the answers captured before it. | The spec says to save what was captured; a report on a broken interview could mislead. |
| 15 | When is the interview *completed* vs *ended early*? | Completed = every planned question and its follow-up was answered. Anything less is ended early, including End interview on the last question before its follow-up. | |
| 16 | Timer baseline for the on-screen timer, the 2:30 warning and the 3:00 limit | They start when the question finishes playing, which is when recording starts. **Answer length** in the report still runs from the first word, as the spec defines. | The user can see a timer before they start talking, and the limit can't be dodged by staying silent. |
| 17 | Time to start | Measured from the end of the spoken question (recording start) to the first transcribed word. | The spec's "end of the question" is only observable as the end of the audio. |
| 18 | "Nothing was transcribed" | The user sees "We didn't catch anything…" and recording restarts for the same question. There is no limit on retries, and End interview is always available. | Spec: never move on with an empty answer. |
| 19 | AI error or timeout (each step) | The user is told in plain words ("…Trying again…") and the step is retried once automatically. If it fails again, the interview is saved as **failed** with what was captured. A failed report is different: the interview keeps its status and the Report screen shows **Retry**. | Spec failure table. |
| 20 | Unsupported browser | Setup names the browser and **blocks Start**. Support is checked by browser and by the needed features (microphone, recorder, AudioWorklet, WebSocket, HTTPS). | Starting in a browser that then fails mid-interview is a worse experience. |
| 21 | Filler words that need judgement | "um", "uh" (and stretched spellings) and "basically" are counted by code. "You know", "I mean", "kind of" and "sort of" are counted by code with context rules ("what kind of", "do you know" are not fillers). **"Like" as filler** is counted by the analyzer model. The report lists the counted words. | The spec lists "like (as filler)", which no fixed rule can decide. |
| 22 | Report quotes | Every quote the analyzer returns is **checked against the transcript**. A report whose quote isn't really in the transcript is rejected (and retried), and an unverifiable rambling quote is dropped. | F2 requires real quotes; the spec forbids showing things that didn't happen. |
| 23 | Report order | The **3 fixes come first**, then each answer. | The Report mock-up and its caption say so twice; F4's "ends with" is the outlier. |
| 24 | Can a user open an interview they deleted by its link? | **No**, they get "not found". Team and Instructor still can. | It "disappears" for the user (H3). |
| 25 | Running two interviews at once | Starting a second while one is active in another tab is refused with an explanation. | Avoids confusing duplicate counts. |
| 26 | Team accounts and the cap message | Setup says "Team account: no daily limit." instead of "N of 3 left". | A5 exempts them. |
| 27 | Sign-in implementation | Server-side Google OAuth (authorization code flow, verified ID token, signed HTTP-only session cookie). No Firebase browser SDK. | P3 / check 14: no key of any kind appears in page source. |
| 28 | Live transcript | Display only. The saved transcript, the measures and the report come from re-transcribing the full recording after Done answering. If the live stream fails, the answer is still recorded, and the user sees a note. | The full recording gives more accurate words and timings. |
| 29 | AI cost | Estimated from token and audio usage at list prices in `lib/pricing.ts`. | Providers don't return a price per call. Check the rates there before relying on the numbers. |
| 30 | Help page while signed out | The sign-in page includes a short "How it works". The full Help page is behind sign-in. | A1: nothing beyond the landing page works signed out. |

## Added after the accessibility review (approved by the project owner)

| # | Topic | Decision |
|---|---|---|
| 31 | WCAG 2.2.1 Timing Adjustable vs spec I6 (3:00 limit) | The default stays 3:00 with a warning 30 s before. **Settings → Advanced → "+2 minutes"** (off by default) adds a button to that warning that extends the current answer by 2 minutes, as often as needed. Each answer saves its final limit and the number of extensions. |
| 32 | "Answer length" flag when time was added | Flagged above **two thirds of that answer's limit** (2:00 at the default 3:00, so the spec's rule is unchanged for everyone else; 3:20 at 5:00). Under 30 s is still flagged. |
| 33 | Long answers | Recording at 32 kbps keeps a 16-minute answer under the 4 MB upload limit. Anything longer is rejected with a message. |
| 34 | Camera self-view (Advanced) | Off by default. When on, the Interview screen shows a mirrored camera preview to practice eye contact. It's **never recorded, saved or sent**, so spec P4 and the "no video" exclusion still hold. If the camera is blocked, the interview continues without it. |
| 35 | Focus mode (Advanced) | Off by default. Hides the live transcript (the user can still show it) and the running timer. Time warnings still appear. |
| 36 | Settings → General | Default length and default target role (saved on the account) pre-fill Setup. The preferred microphone is saved **on that device only** (browser storage), because microphone IDs differ per device; if it's unplugged, Setup falls back to the default microphone. |
| 37 | Settings → Account | Name, email, account type and first sign-in (read-only, from Google), the accepted recording notice with its date, and Sign out. |
| 38 | Accessibility fixes | Darker indigo for text in light mode (#3241be); darker green chip text; placeholders only appear while a field is focused and at full contrast; Length control and tab bars wrap on narrow screens; menus and dialogs use more opaque glass; the interview question is the page's `<h1>`; screen readers hear one short announcement per phase instead of the ticking timer; landing-page motion stops within 5 s. |
| 39 | Public privacy page | Google requires a public privacy-policy link to publish the sign-in app, so `/privacy` is reachable signed out (a static page with no data; A1's "nothing beyond the landing page works" is read as "no features"). It restates the recording notice and P4, and gives an email for full erasure requests. |
| 40 | Hosting | Deployed on **Render** (Free instance, Ohio) instead of Vercel, by the project owner's choice. The Free instance sleeps after 15 minutes idle, so the first visit after a quiet spell takes about a minute. SETUP.md also covers a Linux VPS. |
| 41 | Version page | Team-only `/team/version` shows the running commit, its message, build and server-start times, and checks every 15 s so a new deploy is visible without the Render dashboard. |
| 42 | Follow-up cues | Testing showed follow-ups felt like separate questions. The interviewer now says a short lead-in before each turn ("First question.", "Next question, 2 of 3.", "Last question.", "A follow-up on that."); it's part of the question audio but not the stored question text, so reports and transcripts are unchanged. On screen, the progress bar shows each question as a pair of steps, and a follow-up shows "Follow-up on your answer to:" with the original question. |
| 43 | Repeat the question | Saying a short repeat request ("Could you repeat that?", "Pardon?") in the first 15 s of an answer, with nothing else said, replays the question and restarts the answer; a **Repeat question** button does the same. Only a finished phrase that is *only* the request counts, so answers that mention repeating never trigger it. The count is saved per turn and shown in the transcript. |
| 44 | Prompt injection | Candidate text (answers, target role) is fenced in tags and declared to be data in every system prompt (from prompt versions v2). Questions, follow-ups, report notes and fixes are checked before they're spoken or shown; a follow-up that fails twice is replaced with a neutral standard one (logged). A follow-up that repeats the main question counts as a failure. Suspected injection is flagged to the team, never blocked, because the model has no tools or other users' data and the measures are computed by code. Target roles lose tag and quote characters. |
| 45 | Evaluation suite | Team-only `/team/evals` runs 20 scripted cases (follow-ups, reports, voice) through the live prompts on the server, with a Sonnet judge, a blind swap test for generic notes, and saved run history. See TESTING.md. |
| 46 | Peer-testing questions | The rating box adds two Yes/Somewhat/No questions (follow-ups connected; report specific) and an optional "where did you get confused?", saved with the rating and in the CSV export. |
| 47 | First live evaluation run | 19/20, then a rerun found 4 failures: two were test bugs (the word-overlap check shouldn't apply to injection answers; hyphenated words were counted as two errors), one was the interviewer saying "I'm not able to follow that request" (prompt now says to move on without mentioning it, follow-up v3), and one was a real bug: with a single answer, the report could point a fix at a nonexistent answer 2 and fail validation. The prompt now lists the valid answer numbers (report v3), and a single-answer report repairs a wrong number instead of failing. |
