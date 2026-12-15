# LLMterview: setup and deployment

This takes about 30–40 minutes the first time. You'll create five things: a Firebase project, a Google sign-in client, a Deepgram key, an Anthropic key and a Vercel deployment. You'll then paste their values into Vercel as environment variables.

**Never commit any of these values to the repository.** They go only in Vercel's Environment Variables (and in `.env.local` on your own computer if you run the site locally).

You will collect these values as you go (see `.env.example`):

```
APP_URL  SESSION_SECRET
GOOGLE_CLIENT_ID  GOOGLE_CLIENT_SECRET
FIREBASE_PROJECT_ID  FIREBASE_CLIENT_EMAIL  FIREBASE_PRIVATE_KEY  FIREBASE_STORAGE_BUCKET
DEEPGRAM_API_KEY  ANTHROPIC_API_KEY
TEAM_EMAILS  INSTRUCTOR_EMAILS
```

---

## 1. Put the code on GitHub

1. Create a **new private repository** on GitHub, for example `llmterview`. Leave it empty: no README, no .gitignore.
2. Push this folder to it:
   ```bash
   git init && git add . && git commit -m "LLMterview v1"
   git branch -M main
   git remote add origin https://github.com/<you>/llmterview.git
   git push -u origin main
   ```
   `.gitignore` already excludes `.env*`, `node_modules` and service-account files.

## 2. Create the Firebase project (database and audio storage)

1. Go to <https://console.firebase.google.com> → **Create a project** → name it `llmterview`. Google Analytics is not needed.
2. **Upgrade to the Blaze (pay-as-you-go) plan**: click the plan name at the bottom left → **Upgrade**, and attach a billing account. Cloud Storage requires Blaze for new projects. Small projects usually stay inside the free allowance, but you can set a **budget alert** under Google Cloud Billing → Budgets & alerts (for example $5).
3. **Firestore**: Build → **Firestore Database** → Create database → **Production mode** → choose a location near your users (for example `nam5` or `us-east1`). You can't change the location later.
4. Firestore → **Rules** tab → replace the rules with the contents of `firestore.rules` from this repo → **Publish**. These rules deny all browser access; the site reaches the data only from its server.
5. **Storage**: Build → **Storage** → Get started → Production mode → same region. Then **Rules** tab → paste `storage.rules` → **Publish**.
6. Storage's bucket name is shown at the top of the Files tab, for example `llmterview-1234.firebasestorage.app`. This is `FIREBASE_STORAGE_BUCKET` (without `gs://`).
7. **Service account**: ⚙️ Project settings → **Service accounts** → **Generate new private key** → this downloads a JSON file. From it, take:
   - `project_id` → `FIREBASE_PROJECT_ID`
   - `client_email` → `FIREBASE_CLIENT_EMAIL`
   - `private_key` → `FIREBASE_PRIVATE_KEY`. Paste the whole value exactly as it appears in the file, including its first and last marker lines and the `\n` sequences.
   Keep the JSON file private and delete it once the values are in Vercel.

You don't need to register a Web app or copy a Firebase web config. LLMterview never uses Firebase in the browser.

## 3. Create the Google sign-in client

Use the **same Google Cloud project** Firebase created: <https://console.cloud.google.com>, then pick `llmterview` in the project picker.

1. **APIs & Services → OAuth consent screen** (shown as "Google Auth Platform → Branding" in newer consoles):
   - App name `LLMterview`, user support email = you, developer contact = you.
   - **Audience: External.**
   - Scopes: only `openid`, `email` and `profile`, which are the defaults. These are non-sensitive, so Google review isn't needed.
   - **Publish the app** (Audience → *Publish app* → status **In production**). In "Testing" status only listed test users can sign in, which would break spec A2 ("Any Google account may sign in").
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**, name `LLMterview web`.
   - **Authorized redirect URIs**: add `https://<your-vercel-domain>/api/auth/callback`. You'll know the domain after step 5. You can come back and add it, and add `http://localhost:3000/api/auth/callback` for local development.
   - Create → copy **Client ID** → `GOOGLE_CLIENT_ID`, and **Client secret** → `GOOGLE_CLIENT_SECRET`.

## 4. Get the AI keys

**Deepgram** (speech-to-text, live transcript, interviewer voice)
1. Sign up at <https://console.deepgram.com>.
2. **API Keys → Create a New API Key**. Give it **Member** permissions or higher, which the 30-second browser tokens for the live transcript need.
3. Copy it → `DEEPGRAM_API_KEY`.

**Anthropic** (questions, follow-ups, report)
1. Sign up at <https://platform.claude.com>, add billing or credits.
2. **API Keys → Create Key** → `ANTHROPIC_API_KEY`.
3. Recommended: set a monthly spend limit under Limits.

## 5. Deploy on Vercel

1. <https://vercel.com/new> → **Import** the GitHub repository from step 1. The framework preset is detected as Next.js; keep the defaults.
2. Before clicking Deploy, open **Environment Variables** and add every value:

   | Name | Value |
   |---|---|
   | `APP_URL` | `https://<project>.vercel.app`. Use your final domain, with no trailing slash. If you don't know it yet, deploy once, then set it and redeploy. |
   | `SESSION_SECRET` | A long random string. Generate one with `openssl rand -base64 48`, or any password generator (48+ characters). |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from step 3 |
   | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` | from step 2 |
   | `DEEPGRAM_API_KEY`, `ANTHROPIC_API_KEY` | from step 4 |
   | `TEAM_EMAILS` | `email@nightscri.pt,yonatanmgoldstein@gmail.com` |
   | `INSTRUCTOR_EMAILS` | the instructor's Google email, if known |

3. **Deploy.** When it's live, copy the domain (Settings → Domains).
4. Make sure `APP_URL` matches that domain exactly, then go back to the Google OAuth client (step 3.2) and add `https://<domain>/api/auth/callback` as a redirect URI. If you changed `APP_URL`, **redeploy** (Deployments → ⋯ → Redeploy).

Vercel serves everything over HTTPS (spec P5), and the site also sends a Strict-Transport-Security header.

## 6. Changing Team and Instructor accounts without code (spec A6)

Either:
- **Firestore console → Start collection** `config` → document ID `access` → add array fields `team` and `instructor` containing email strings. Changes apply on the next page load; no redeploy is needed.
- or edit `TEAM_EMAILS` / `INSTRUCTOR_EMAILS` in Vercel and redeploy.

Both lists are merged.

## 7. Check it (acceptance checks)

Run through `README.md → Acceptance checks` on the live site. Before submitting:
```bash
npm install
npm test                         # measures, filler counting, time zones
npm run scan-secrets             # spec check 14 on the repository
npm run build && node scripts/scan-secrets.mjs .next/static   # and on the browser bundle
```

## 8. Data retention (recommended)

Per the spec, deleting an interview hides it from the user but keeps the audio and transcript for the team. That's fine for a class project. Before opening the site to the general public, decide how long recordings are kept, and give users a way to request real deletion. See `SPEC_ISSUES.md`.

## Running locally (optional)

```bash
cp .env.example .env.local   # fill it in; APP_URL=http://localhost:3000
npm install
npm run dev
```
Microphone access needs `localhost` or HTTPS. Phones on your network need an HTTPS tunnel.

## Offline evaluation (spec D2)

Team view → **Export interviews** downloads a JSON file. To rerun the analyzer with a new prompt and compare against the saved reports:
```bash
cp lib/prompts.ts my-prompts.ts      # edit reportPrompt and PROMPT_VERSIONS.report
ANTHROPIC_API_KEY=... npm run rerun-report -- llmterview-interviews-2026-12-16.json my-prompts.ts --limit 10
```
It prints old and new top fixes side by side and writes `exports/rerun-<time>.json`. Saved reports on the site are not changed.
