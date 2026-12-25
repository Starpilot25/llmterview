# LLMterview: setup and deployment

This takes about 30–40 minutes the first time. You'll create five things: a Firebase project, a Google sign-in client, a Deepgram key, an Anthropic key and a host for the site. The live site runs on **Render** (section 5). Section 6 shows how to run it on your own **Linux VPS** instead.

**Never commit any of these values to the repository.** They go only in your host's environment variables (Render's Environment tab, or the `.env.production` file on a VPS), and in `.env.local` if you run the site locally.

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

0. Firebase requires **2-Step Verification** on your Google account (Google Account → Security).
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
   Keep the JSON file private and delete it once the values are in your host's environment.

You don't need to register a Web app or copy a Firebase web config. LLMterview never uses Firebase in the browser.

## 3. Create the Google sign-in client

Use the **same Google Cloud project** Firebase created: <https://console.cloud.google.com>, then pick `llmterview` in the project picker.

1. **APIs & Services → OAuth consent screen** (shown as "Google Auth Platform → Branding" in newer consoles):
   - App name `LLMterview`, user support email = you, developer contact = you.
   - **Audience: External.**
   - Scopes: only `openid`, `email` and `profile`, which are the defaults. These are non-sensitive, so Google review isn't needed.
   - **Branding:** set *Application home page* to your site's address and *Application privacy policy link* to `https://<your-domain>/privacy` (the site includes that page). Add your domain under *Authorized domains*.
   - **Publish the app** (Audience → *Publish app* → status **In production**). In "Testing" status only listed test users can sign in, which would break spec A2 ("Any Google account may sign in").
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**, name `LLMterview web`.
   - **Authorized redirect URIs**: add `https://<your-domain>/api/auth/callback` (for Render: `https://<service-name>.onrender.com/api/auth/callback`), plus `http://localhost:3000/api/auth/callback` for local development.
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

## 5. Deploy on Render

1. Give Render access to the repository: GitHub → Settings → Applications → Render → Configure → add the repository.
2. <https://dashboard.render.com> → **New → Web Service** → pick the repository. Render detects Next.js and fills in:
   - Build command: `npm install && npm run build`
   - Start command: `npm run start`
3. Region: the one nearest your users (we use **Ohio, US East**, next to the Firestore `nam5` database). Instance: **Free** works but sleeps after 15 minutes without visitors, so the next visit waits about a minute; **Starter** ($7/month) stays on.
4. **Environment variables** (the *Add from .env* button takes several at once):

   | Name | Value |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `APP_URL` | `https://<service-name>.onrender.com` (no trailing slash) |
   | `SESSION_SECRET` | click **Generate** for a random value |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from step 3 |
   | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` | from step 2 |
   | `DEEPGRAM_API_KEY`, `ANTHROPIC_API_KEY` | from step 4 |
   | `TEAM_EMAILS` | `maorninja@outlook.com,yonatanmgoldstein@gmail.com` |
   | `GRADER_KEY` | the class key for the AI grader's test sign-in at `/grader` (from the course; never commit it) |
   | `INSTRUCTOR_EMAILS` | the instructor's Google email, if known |

   Render sets `PORT` itself. Paste `FIREBASE_PRIVATE_KEY` exactly as it appears in the JSON file, `\n` sequences included.
5. **Deploy web service.** Every push to `main` redeploys automatically. Render serves HTTPS and the site sends a Strict-Transport-Security header (spec P5).

## 6. Or: deploy on your own Linux VPS

Tested layout: Ubuntu 24.04 (or Debian 12), Node 22, nginx as an HTTPS reverse proxy, systemd to keep the app running. Commands assume a sudo user and a domain (e.g. `interview.example.com`) whose DNS A record points at the server.

1. **Install Node 22, nginx, certbot and git**
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx git
   ```
2. **Create an app user and get the code**
   ```bash
   sudo adduser --system --group --home /opt/llmterview llmterview
   sudo -u llmterview git clone https://github.com/<you>/llmterview.git /opt/llmterview/app
   cd /opt/llmterview/app && sudo -u llmterview npm ci && sudo -u llmterview npm run build
   ```
   (For a private repository, use a deploy key or a fine-grained token with read access.)
3. **Environment file**: create `/opt/llmterview/app/.env.production` with every variable from the table in section 5 (`APP_URL=https://interview.example.com`; generate `SESSION_SECRET` with `openssl rand -base64 48`), then lock it down:
   ```bash
   sudo chown llmterview:llmterview /opt/llmterview/app/.env.production
   sudo chmod 600 /opt/llmterview/app/.env.production
   ```
   For `FIREBASE_PRIVATE_KEY`, wrap the value in double quotes and keep the `\n` sequences.
4. **systemd service** `/etc/systemd/system/llmterview.service`:
   ```ini
   [Unit]
   Description=LLMterview
   After=network.target

   [Service]
   User=llmterview
   WorkingDirectory=/opt/llmterview/app
   Environment=NODE_ENV=production
   Environment=PORT=3000
   ExecStart=/usr/bin/npm run start -- -H 127.0.0.1
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   ```bash
   sudo systemctl daemon-reload && sudo systemctl enable --now llmterview
   ```
5. **nginx** `/etc/nginx/sites-available/llmterview`:
   ```nginx
   server {
     server_name interview.example.com;
     client_max_body_size 6m;          # answer recordings are up to ~4 MB
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_read_timeout 90s;         # report generation can take up to a minute
     }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/llmterview /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d interview.example.com   # free HTTPS certificate, auto-renewing
   ```
6. **Firewall**: `sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable`. Port 3000 stays private.
7. Add `https://interview.example.com/api/auth/callback` to the Google OAuth client's redirect URIs and the domain to *Authorized domains* (section 3).
8. **Updating**:
   ```bash
   cd /opt/llmterview/app && sudo -u llmterview git pull && sudo -u llmterview npm ci && sudo -u llmterview npm run build && sudo systemctl restart llmterview
   ```
   Logs: `journalctl -u llmterview -f`.

## 7. Changing Team and Instructor accounts without code (spec A6)

Either:
- **Firestore console → Start collection** `config` → document ID `access` → add array fields `team` and `instructor` containing email strings. Changes apply on the next page load; no redeploy is needed.
- or edit `TEAM_EMAILS` / `INSTRUCTOR_EMAILS` in your host's environment and restart.

Both lists are merged.

## 8. Check it (acceptance checks)

Run through `README.md → Acceptance checks` on the live site. Before submitting:
```bash
npm install
npm test                         # measures, filler counting, time zones
npm run scan-secrets             # spec check 14 on the repository
npm run build && node scripts/scan-secrets.mjs .next/static   # and on the browser bundle
```

## 9. Data retention (recommended)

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
