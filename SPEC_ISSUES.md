# LLMterview — Problems found in the AI Interview Simulator v1 spec

This is a list of things in the v1 spec that are contradictory, implausible, undefined or plainly wrong, plus places where it conflicts with the homework brief. Many read like AI-written text that was never checked: the same rule is stated in a mock-up, in a sentence and in a numbered rule, and the copies drift apart. I checked the arithmetic and quotes against the text. The 9-fillers-in-70-seconds sample is correct (9 / 1.17 min = 7.7 per minute), so it is not listed. Each item ends with how LLMterview handles it.

## Contradictions

**Turn end: Done only, or 3:00 limit.** I2 vs I6, Interview mock-up. I2 says "A turn ends only when the user clicks Done answering," and I6 says "the turn ends at 3:00." Both cannot be true, and the spec does not say whether the 3:00 cutoff submits the answer or discards it.
How LLMterview handles it: Done answering is the normal end. At 2:30 the user is warned, and at 3:00 the answer is submitted automatically and marked "Stopped at 3:00" in the transcript.

**Top 3 fixes: first or last.** F4 vs Report mock-up. F4 says the report "ends with the top 3 things to fix." The mock-up caption says "three fixes first," and the text says "The report leads with the three fixes."
How LLMterview handles it: the three fixes are at the top, because the mock-up states it twice and that is the better reading experience.

**Delivery feedback is both the point and out of scope.** Problem statement vs "Not required in v1." The problem says current tools "say nothing about your delivery," but "Feedback on vocal tone and delivery" is excluded. Filler words, pauses and timing are delivery.
How LLMterview handles it: the report gives the four defined measures, plus notes on composure (an angry, nervous or off-track answer) and on repeated words. The team's current rules also let the interviewer comment on tone before its next question, a listed deviation from F1.

**Recordings go "only" to AI services, yet the team reads them.** P4 vs A4, T1. P4 says transcripts "are not shared or used for anything else," but A4 and T1 let the team and instructor read and hear them, and T2 exports them.
How LLMterview handles it: the notice and the privacy text name the team, the instructor and the two AI providers (Deepgram and Anthropic), and P4 is read as "no other third parties."

**A failed report is two different failures.** Failure cases rows "AI service error" vs "Report cannot be produced"; I7. A report-step AI error that fails twice should save the interview as failed, but the last row says the interview "stays saved" and offers Retry. The two rows also give different statuses.
How LLMterview handles it: if only the report fails, the interview keeps its status (completed or ended early) and the Report screen offers Retry. "Failed" is used only when the interview itself could not continue.

**"Unchanged" report vs rerun and Retry.** Acceptance check 8 vs D2, Failure cases. D2 reruns the analyzer to make a new report, and Retry makes one too, so "unchanged" is not guaranteed. The spec does not say whether the old report is replaced.
How LLMterview handles it: once a report is saved it is never overwritten. Retry only runs when no report exists, and the offline rerun script writes its new reports to a separate comparison file.

**Setup always shows a limit that Team accounts do not have.** Setup mock-up ("2 of 3 interviews left today") and sentence vs A5. The sentence says Setup shows how many are left, with no exception for exempt accounts.
How LLMterview handles it: exempt accounts see "No daily limit."

## Implausible or unmeasurable requirements

**5 seconds to first word.** I4. "Starts speaking within 5 seconds of Done answering." That has to include the final transcript, a model call that reads the answer, and speech synthesis. The retry-once rule and the unspecified AI timeout can push it past 5 seconds.
How LLMterview handles it: the main questions are written once at the start, so moving to the next main question needs no model call. Follow-ups use the fast Claude Haiku model with a 12-second timeout, then Deepgram speech, which starts playing while the rest is still being made. The spec's own retry rule can still exceed 5 seconds.

**Report in 60 seconds for any length.** F1. A Standard interview can have 5 questions with up to 2 follow-ups each, so up to 15 answers to analyze, and acceptance check 5 tests only Short.
How LLMterview handles it: one Claude Sonnet call analyzes all answers (with none to two follow-ups per question, Short has 3 to 9 answers and Standard 5 to 15). The screen shows a spinner and a seconds counter while it works.

**"Like (as filler)" cannot be counted deterministically.** Measures table. "like," "I mean," "kind of" and "sort of" are fillers only in some uses. A counter cannot tell, and the spec does not say whether a counter or the model decides.
How LLMterview handles it: "um", "uh" and "basically" are counted by code. "You know", "I mean", "kind of" and "sort of" are counted by code with simple context rules ("what kind of" is not counted). "Like" is judged by the model. The Measures button on each answer lists the counted words so the user can check them. Sounds that aren't on the spec's list ("hmm", "er") count too under the team's current rules; with that rule off, they are listed separately.

**Counting "um" when speech-to-text removes it.** Acceptance check 6 ("the filler count... is 4, 5 or 6") vs the measures table. Many speech-to-text models, such as OpenAI Whisper, drop "um" and "uh" by default, so the check fails unless the provider keeps them.
How LLMterview handles it: Deepgram with filler words turned on.

**A filler check that allows for its own error.** Acceptance check 6 vs the measures table. Five "um"s may be counted as 4, 5 or 6, so the spec accepts that the count can be off by 20%. The flag has no such margin: "more than 5 per minute" is exact, so a one-word miscount can decide whether an answer is flagged.
How LLMterview handles it: it keeps the spec's exact threshold, and the Measures button lists the words that were counted, so the user can judge a borderline flag.

**15 seconds of silence must not end the answer.** Acceptance check 3 vs I2. Streaming speech-to-text normally closes on silence (end-of-speech detection) or drops idle connections. A 15-second gap is longer than most defaults.
How LLMterview handles it: end-of-speech events never end a turn; only Done answering or the 3:00 limit does. Audio, including silence, streams continuously, so the live transcript connection stays open.

**"Rambling" is two different things, judged by a model.** Measures table. "Repeats a point" is about repetition, but "never reaches a result" is about structure, and some honest answers about ongoing work have no result. "The analyzer judges so" makes the flag circular, and it is a yes/no unlike the other three measures. The flag must also quote "where," but an answer that never reaches a result has no such place: the problem is something that was never said.
How LLMterview handles it: it follows the spec with one yes/no flag, and when it's Yes it shows the analyzer's reason and a quote that is checked against the transcript. The card header says "Rambling", the player marks it on the timeline, and the quoted sentence is highlighted in the transcript.

**"Time to start" has no clear starting point.** Measures table vs Interview screen. "The end of the question" can mean when the text appears or when the spoken audio ends. It is also unclear what happens when the user starts speaking before the question finishes.
How LLMterview handles it: recording starts the moment the question audio finishes, and time to start is the first word's position in that recording. Speech during the question isn't recorded.

**A 10-second start limit punishes thinking.** Measures table vs Problem statement. The spec faults today's voice modes because they "cut you off when you pause to think," then flags any answer that starts more than 10 seconds after the question. Taking a moment to pick a good example is sound interview practice, so the flag marks good behavior as a problem.
How LLMterview handles it: it follows the spec's 10-second flag, but nothing is cut off, the interview screen says "Pausing never ends your turn", and a wait under 10 seconds isn't marked at all.

**Flag thresholds ignore follow-ups and the answer limit.** Measures table vs I3, I6. A follow-up that is answered in 20 seconds is flagged "under 30 seconds," although short answers are normal for follow-ups. The 2-minute flag is also below the 3-minute limit that I6 allows.
How LLMterview handles it: it applies the spec's thresholds to every answer, as written, unless the team turns off the follow-up rule on the Interview rules page. Follow-ups are threaded under the answer they follow, each with its own player, so a short follow-up is easy to read in context.

**"No API key in the browser" with Firebase.** P3, acceptance check 14. Firebase web configuration (including an apiKey) is public by design and appears in page source, so a search for "keys" will find it. P3 also does not separate secret keys from public identifiers.
How LLMterview handles it: it doesn't use the Firebase browser SDK at all. Google sign-in is a server-side OAuth flow, and Firebase is used only from the server, so no key of any kind is in the page source. Deepgram's live transcript uses a 30-second token issued by the server.

**Deletion that deletes nothing.** H3, A4, P2, P4, acceptance check 13. The word "Delete" misleads: people expect it to erase their recording, but check 13 requires the interview to still be in Team view afterwards. The first-visit notice does say so, but that may be weeks before someone presses the button. It also sits badly with P4, which promises recordings go only to the AI services and "are not shared or used for anything else": the only reason to keep a deleted recording is for the team to use it. "Nothing is erased" means the voice recording is kept forever, with no retention period, and the user cannot remove it. That is not a real delete, and under privacy laws such as GDPR it would not be allowed for a general public sign-up (A2).
How LLMterview handles it: it follows the spec, and says so where it matters: in the notice, under the History list, and in the Delete confirmation ("It will be removed from your History. The team and the instructor keep their copy."). Anyone can ask by email for full erasure (the address is on the Privacy page). SETUP.md recommends the owner set a retention period and a way to ask for real deletion before opening it to the public.

**Cap that failed interviews skip, and cost.** A3 vs Failure cases, Team view sample. Failed interviews do not count toward the cap, but the sample row costs $0.12. A cap exists to limit spend, so retries of failing interviews are unlimited.
How LLMterview handles it: failed interviews are excluded as written, but only when a logged AI error stopped them, so a user can't mark their own interview failed to get the slot back. Every AI call, including those for failed attempts, is logged with its cost and counted in the Team view average.

**Qualities that no acceptance check can test.** I1, S2, I3, acceptance check 4. "Balanced and businesslike," "The questions fit that role" and "refers to something specific" are model-judged. Check 4 can pass or fail on the same input.
How LLMterview handles it: it puts these requirements in the prompt and treats check 4 as a manual check.

## Undefined behavior

**"Question 2 of 3" once follow-ups exist.** Interview mock-up, S3, I3, I7. Short has 3 questions, but each answer gets 1 or 2 follow-ups. It is unclear whether follow-ups count in the header, and who picks 1 or 2.
How LLMterview handles it: the header counts main questions only and shows a "Follow-up" label. A question gets a follow-up, and at most a second one, only when the answer leads to it (something important left unexplained, or no result). The team can change this on the Interview rules page.

**Follow-ups that never end.** I3 vs F2, F3. I3 asks for 1 or 2 follow-ups "after each answer." F2 and F3 use "each answer" without excluding follow-up answers, and if a reply to a follow-up is an answer too, it needs its own follow-up, and so on. Read literally, the first question never finishes.
How LLMterview handles it: follow-ups belong to the main question, with at most two for each, and the next main question comes after them.

**"Per answer" in the report.** F2, F3, F4, Report mock-up. Follow-up answers are answers too, but the mock-up lists "Answer 1, 2, 3" for three questions, and the measures would apply to all answers.
How LLMterview handles it: each main question and its follow-ups form one numbered answer with one note and quote. Follow-ups are threaded under the answer they follow. Each answer has its own player, which marks speech, filler words, long silences and rambling on a timeline, and the card header names any problem. One Answer length chart per interview compares each answer's actual time with the AI's typical time and the 0:30 minimum.

**Calendar day has no time zone.** A3, acceptance check 9, History "Dec 9". Midnight depends on the server, the browser or the user. Dates also have no year.
How LLMterview handles it: the day is the user's own calendar day in the browser's time zone, and Setup shows the local reset time. Dates show a year only when it isn't the current year.

**Detection time for "ended early."** Failure cases ("Connection lost or tab closed"). A server cannot know a tab closed. The status list has no "in progress," and nothing says how long to wait, or whether a report is produced (I7 says it should).
How LLMterview handles it: the browser sends a heartbeat every 30 seconds and a signal when the tab closes. After 2 minutes with no activity, the interview is marked ended early, and its report is produced when it is opened.

**What counts toward the cap.** A3, Setup mock-up. Completed and failed are covered, but ended early and abandoned interviews are not. The cap is also checked at start, while failure is known later.
How LLMterview handles it: completed, ended-early and deleted interviews count, and a lost connection is ended early. Failed ones, which means an AI error stopped them, don't count, even after starting.

**Timer baselines.** Interview mock-up ("1:12 so far"), I6, Measures table. Answer length starts at the first word, while the 2:30 warning and 3:00 limit do not say when they start.
How LLMterview handles it: the on-screen timer, the 2:30 warning and the 3:00 limit run from the end of the question, when recording starts. Answer length in the report runs from the first word, as defined.

**Averages and tiles.** T3, Team view mock-up. 42 started, 35 completed and 3 failed leaves 4 unexplained. "Average AI cost" does not say whether failed interviews are included, and "Report rating" does not say whether unrated interviews are skipped. The status column also shows "Failed: AI timeout," but the data model has no failure reason field.
How LLMterview handles it: average cost is over every started interview, including failed ones. The rating average counts only rated interviews. A failure reason is saved with each failed interview.

**Team and Instructor roles are identical.** A5, A6. They have the same view and the same cap exemption, and A6 names "a list" of emails, so nothing says which person has which role.
How LLMterview handles it: two lists (an environment setting plus a database document that can be edited without code), with the same permissions, as the spec says.

**Empty or very short interviews.** I7, acceptance check 7, F4. If the user ends before any answer there is nothing to report, and with one answer "exactly 3 fixes," each pointing to a different answer, is hard to satisfy. "Nothing was transcribed" can also loop forever.
How LLMterview handles it: with no answers there is no report, and the screen says so. With one answer, all 3 fixes can cite it. If nothing was transcribed, the user is asked to answer again, and End interview is always available. Under the team's current rules, three in a row end the interview.

## Likely AI-writing artifacts

**Denials of things nobody proposed.** A1, A2, Sign-in mock-up. "There is no passcode," "No password. No invitation needed." These read as leftovers from an earlier draft.
How LLMterview handles it: it implements Google sign-in only and leaves out the passcode wording.

**Unsupported problem statement.** Problem and users. "There is no realistic way to practice... alone" is false (recording yourself, existing tools and human peers), and the claim about voice modes cutting users off is not supported.
How LLMterview handles it: it does not repeat these claims on the site.

**Mock-ups that are "layout only" but also normative.** Screens section. The spec says every name and number is sample data, then uses the mock-ups to define behavior ("Hide," "Show," "Built-in," dates). Sample dates such as Dec 9 are after the spec date of Dec 8.
How LLMterview handles it: the numbered rules win over mock-ups.

**Placeholder author and unreachable source.** Header, intro. "@Someone" is a template placeholder, and the MVP link points to a Slack workspace most readers cannot open. The homework links a claude.ai artifact instead.
How LLMterview handles it: it ignores the link and uses only this spec and the homework.

## Conflicts with the homework brief

**Phone use.** Failure cases ("on a laptop or desktop"), Setup mock-up vs the homework ("usable on a phone as well as a laptop"). A spec-compliant site fails the "Works everywhere" criterion.
How LLMterview handles it: it supports phones, and any browser with the features an interview needs can start, whatever its name.

**"Pauses" missing.** The homework MVP lists "answer quality, filler words, rambling, pauses." The spec has no pause measure, only time to start and answer length.
How LLMterview handles it: it follows the spec's measures on each answer's player timeline. Long silences inside answers are marked too, from 3 seconds within a sentence and 5 seconds between sentences. The wait before the first word is marked only when it's over 10 seconds.

**No documentation or help.** The homework scores "Clear documentation," and the spec has no help page.
How LLMterview handles it: it adds a Help / How it works page.

**Unexplained waits.** F1 allows 60 seconds with no progress display, but the homework scores "Speed" and "no long, unexplained waits."
How LLMterview handles it: the report screen shows a spinner and a seconds counter, and every wait in the interview says what is happening.
