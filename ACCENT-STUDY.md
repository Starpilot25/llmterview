# Accent study with real recordings (plan only)

Nothing here has been built, and no recordings have been collected.

**Question:** does LLMterview mishear some groups of English speakers more than others, and does that lead to unfair notes?

It measures the speech recognizer, not the speakers. The app won't guess, label or score anyone's accent.

## What to collect

- **Volunteers only**, recruited for this study. Don't reuse saved interviews: those users weren't asked about this.
- From each person: one set paragraph read aloud, and two short interview answers in their own words. About 5 minutes.
- Their own description of their English, such as "Indian English" or "Hebrew is my first language". Optional, and in their words.
- No names in the files. Use a code for each person, and keep the list of codes separately.

Aim for at least 5 people in each group. That is enough to notice a large gap, but not to prove a small one.

## What to measure

| Measure | How |
|---|---|
| Words misheard | Compare the app's transcript with one typed by a person (`lib/evals/wer.ts`) |
| Names and trade terms misheard | Count them separately, since they cause the worst follow-ups |
| Mishearings the app noticed | Share of wrong words listed in `unclear` (DECISIONS.md #81) |
| Unfair results | Answers wrongly marked nonsense or nervous, and notes based on a misheard word |

Compare the set paragraph between groups first, because everyone says the same words. Report the range within each group too, so one hard recording doesn't stand for everyone.

## Before collecting anything

1. **Ask the instructor** whether the study needs ethics approval.
2. **Write a consent form**: what is recorded, who hears it, which services process it, when it is deleted, and how to withdraw.
3. **Update the privacy page.** It doesn't cover a study.
4. **Check Deepgram's current terms** on keeping audio or using it to improve its models, and opt out if possible.
5. **Set a deletion date** for the recordings.

## Decisions still open

- Which groups to include
- Who recruits volunteers, and who types the reference transcripts
- Where the recordings are stored, and for how long
- What gap would lead to a change, for example twice the error rate of the best group

## Possible fixes, if there is a gap

- Let candidates pick their variety of English for the recognizer
- Run the second transcription on every answer
- Tell the candidate when an answer was hard to hear, and let them correct the transcript
