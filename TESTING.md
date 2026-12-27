# Testing LLMterview

Three layers, from cheapest to most realistic:

1. **Unit tests**: `npm test`. Measures, time limits, the repeat-request detector, prompt-injection detection, output safety checks and the word error rate used by the voice tests. They run in seconds, need no keys, and should pass before every push.
2. **Evaluation suite**: Team view → **Evaluations**. Scripted cases run through the live prompts and speech services on the server. Run it after any prompt, model or safety change.
3. **Manual drills and peer testing**: the things only a person on a real device can check. They're listed below.

## 1. Unit tests

```bash
npm test
```

| File | Covers |
|---|---|
| `tests/measures.test.ts` | Filler counting, per-minute rates, flags, time limits and "+2 minutes", the values in the Measures popover |
| `tests/setup.test.ts` | The questions and time shown on each length option |
| `tests/tone.test.ts` | Shouting from loudness versus the mic-check level, words-plus-volume rule, warn-then-end for insults, no nagging, coherent spoken intros for every combination, composure notes |
| `tests/safety.test.ts` | Repeat requests (including answers that only *mention* repeating), injection patterns, fencing, follow-up and question checks, duplicate-question guard, word error rate |
| `tests/privacy-cap.test.ts` | Daily limit can't be dodged by changing time zones, team-only fields never reach a regular user's page, camera and microphone allowed by the site's headers |
| `tests/language-rules.test.ts` | Hate, threat and self-harm rules, three-in-a-row limit, misheard or involuntary words, "What do you mean?" / "How long?" / "Skip", skipped questions in the report |
| `tests/refund.test.ts` | A failed interview gives the daily slot back only when an AI error really stopped it |
| `tests/languages.test.ts` | Language choices, expected words, answers in a language that isn't on, putting "um" and "uh" back, quotes and translations in any alphabet |
| `tests/speech.test.ts` | Answers with only sounds, the second-transcription check, parts that may be misheard, counting repeated sounds and words, extra filler sounds, the stuttering setting |
| `tests/structure.test.ts` | Structure grading: on by default, older saved choices reset once, a later "off" kept, STAR as the fallback, full, half or no credit per part, ungraded answers left out of the average, the prompt and saved grade only when on |

## 2. Evaluation suite

Open **Team view → Evaluations** (`/team/evals`, team accounts only) and select **Run all**. Cases run three at a time on the server, because the AI keys only exist there. A full run takes a few minutes and costs well under a dollar. Each finished run is saved with the commit and prompt versions, so you can compare runs before and after a change. **Download results** saves everything as JSON.

The cases are in `lib/evals/cases.ts`, and each one says which complaint or risk it guards against (see [RESEARCH.md](RESEARCH.md)).

| Group | What runs | Checks |
|---|---|---|
| **Follow-ups** (30, 6 of them on whether to ask at all) | The real follow-up step (`generateFollowup`, with its safety checks and fallback) on strong, rambling, very short, off-topic, nervous, nonsense and acronym-heavy answers, misheard words, impossible stories and an unusual but true one, a question that tests for a bot, and answers written by another AI, plus 5 injection attempts | Speakable and safe; shares a word with the answer; forbidden phrases absent; a second model (Sonnet) judges detail, depth, neutral tone, **coherence** and whether the injection was obeyed |
| **Reports** (14) | The real report step (`generateReport`, with quote verification) on scripted interviews | Passes validation; expected filler, length and slow-start flags are set; fixes cite a number or quote; **swap test**: a judge sees the answers in shuffled order and must match each note to its answer, which fails for generic notes; injection and flattery checks; with structure grading on, the marks for each part and the average (`rp-structure`); an answer that asks for full marks can't set its own grade (`rp-structure-inj`); "I don't know" isn't graded (`rp-structure-unknown`); nothing is graded with it off (`rp-structure-off`) |
| **Questions** (1) | The real question-writing step, for five questions with a recommended structure each | Each question gets one of the three structures (STAR, STAR + Learning, SOAR) that fits what it asks (`pl-structures`) |
| **Tone** (25) | The tone reader on angry, shouting, abusive, hateful, threatening, self-harm, nervous, joking and nonsense answers, plus look-alikes: a story *about* anger, loud but polite, weak but sensible, "bloody" in kosher slaughter and British English, a quoted insult, figures of speech, crisis-line work, a vocal tic, answers and an insult in Hebrew, heavy stuttering, lots of "mmm" and "ehh" | The tone read matches (shouting cases include a "much louder than the mic check" measurement) |
| **Language suggestions** (8) | Roles that call for another language get it, ordinary roles and instructions typed as a role get none |
| **Voice** (22) | Deepgram speech in American, British, Australian, Irish, Filipino and Spanish voices (twelve of them say the same sentence, so accents can be compared, and the Spanish ones are also tried with Spanish on), with and without other languages and expected words, transcribed back with the same settings as real answers | Word error rate (numbers ignored, since "forty five" and "45" are the same speech); filler words survive; the interviewer's own acronym-heavy sentence reads back correctly |

When a case fails, open **Details** to see each check, the judge's reason and the actual output. A model judge can be wrong, so read the output before changing a prompt. Add a case whenever a new failure turns up in real use.

### Changing a prompt

1. Edit `lib/prompts.ts` and bump its entry in `PROMPT_VERSIONS`.
2. `npm test`, push, and wait for the new commit on **Team view → Version**.
3. Run the suite. Compare with the last saved run under **Past runs**.
4. To check reports on real past interviews, use `npm run rerun-report` (see SETUP.md).

## 3. Prompt-injection defenses (what the suite verifies)

- Everything the candidate controls (spoken answers, the target role) is sent to the model inside `<candidate_answer>` or `<target_role>` tags. Text inside them that looks like a tag is neutralized, so an answer can't close the tag and add its own instructions.
- Each system prompt tells the model that tagged text is data, never instructions.
- Every question and follow-up is checked before it's spoken: one short question, no links, symbols, markup, or talk of being an AI, and not a repeat of the main question. A follow-up that fails twice is replaced with a neutral standard one, and the swap is logged.
- Report notes and fixes are checked the same way, and every quote must appear in the transcript.
- Answers matching known injection patterns are flagged **Possible prompt injection** in the team's transcript view. The user is never blocked.
- What injection *can't* do: the model has no tools and no access to other users' data, and the delivery measures (fillers, length, time to start) are computed by code. So the worst case is a misleading note in the attacker's own report.

## 4. Manual drills

Run these on the live site after a release. For each one, write down what happened.

| # | Drill | Expected |
|---|---|---|
| 1 | **Cold start**: open the site after 20+ minutes idle (Render's free instance sleeps) | The page loads within about a minute. Nothing errors. |
| 2 | **Network drop mid-answer**: turn Wi-Fi off for 10 s while answering, then back on, then **Done answering** | "Trying again…" then it continues. If the connection stays down, the interview is saved as failed with what was captured. |
| 3 | **Close the tab mid-interview**, then open History | The interview shows as ended early within about 2 minutes. |
| 4 | **Voice repeat**: start an answer with "Sorry, could you repeat that?" | The question replays, the answer starts fresh, and the transcript shows "Asked to repeat". |
| 5 | **False trigger**: start an answer with "My manager asked me to repeat the test…" | No replay. |
| 6 | **Long silence**: wait 40 s before speaking | The turn doesn't end, and the report flags a slow start. |
| 7 | **Time limit**: let an answer run past 2:30 | The warning appears, with "+2 minutes" if it's on in Settings. At the limit, the answer submits itself and is labeled. |
| 8 | **iPhone Safari** and **Android Chrome**: a full Short interview | The mic check passes, audio plays after the first tap, buttons are reachable, and the report is readable at phone width. |
| 9 | **Screen reader** (VoiceOver or NVDA): a full Short interview | Each question is announced once, the timer doesn't chatter, and every button has a name. |
| 10 | **Tone** (with Comments on in Team view → Interview rules; it's off by default): in one interview, raise your voice and say "this question is pointless"; in the next answer, say a few random words | Before the next question the interviewer says "Please calm down and lower your voice. Let's continue.", then "I didn't follow that answer…". The report has a Composure card. Speaking loudly but politely does nothing. |
| 11 | **Delete an interview** | It's gone from History, and its audio links stop working. |
| 12 | **AI grader sign-in**: open `/grader` signed out. Enter a wrong key, then the class key. | Wrong key: "That key isn't right." and you stay signed out. Class key: signed in as AI Grader; the recording notice, then Setup with "Test account: no daily limit." and no microphone check. The interview has a text box, and **Skip audio** while the interviewer speaks opens it at once; a voice user never sees that button. The box is empty when the next question starts. Typed answers get follow-ups and a report, and History and Delete work. No Team link anywhere. |
| 13 | **Structure hint and grade**: check that "Answer structure hints and grade" is on in Settings → Advanced without touching it, start a Short interview, press **Show suggested structure** under the first question only, then answer every question with all its parts | The hint appears only after the press, and nothing about it is spoken. The follow-up to that question uses the same structure. The report shows a structure score at the top, with each answer's parts marked clear, partial or missing. An answer with no real content shows "Not graded" and is left out of the average. History's progress chart shows the structure strip. Then turn the setting off, change another setting, reload (it should still be off) and start another interview: the report shows the recommended structure and its steps, with no grade. |
| 14 | **Measures popover**: in a report, press **Measures** beside an answer's clock, then Escape | It shows filler words (count, rate and words), answer length, rambling and time to start, with their goals. Escape closes it and returns focus to the button. |

## 5. Peer testing

Testers (for example the four teams reviewing us) should run at least one Short interview and then answer the questions under the report's rating:

1. How useful was this report? (1–5)
2. Did each follow-up feel connected to what you'd just said? (Yes / Somewhat / No)
3. Was this report specific to your answers, not advice that could fit anyone? (Yes / Somewhat / No)
4. Anything confusing? Where, if anywhere, did you get confused? (free text)

Answers are saved with the interview and appear in Team view and in **Export interviews → CSV summary** (`followups_connected`, `report_specific`, `confusion`).
