# 🎤 Bolo Survey: voice-first government surveys for India

**Theme:** Civic services · *India Runs on Voice* (Scaler × Wispr Flow hackathon)

Government surveys (census, water supply, welfare-scheme verification) are collected by surveyors who listen, interpret, translate and type. The resident **cannot check what was written down**, so answers get misheard, rounded off or recorded inconsistently.

**Bolo Survey** asks each question **aloud in the resident's language**, understands the spoken answer, **checks it for consistency**, **reads every answer back for confirmation**, and sends the record to an office supervisor to **verify** before it counts in the **report**.

## ⚡ For judges: try it in 2 minutes

```bash
git clone https://github.com/rutupatil27/Bolo_Survey.git
cd Bolo_Survey
docker compose up --build
```

1. Open **http://localhost:3000**. The first visit opens **"Create the admin account"** (there is no default password), so choose any name, username and password, and you are logged in as admin.
2. **No API key is needed.** Answers are understood by the built-in offline rules. Optional: copy `.env.example` to `.env` and add a free `GEMINI_API_KEY` for AI understanding, auto-translation and a Gemini voice for languages your device cannot speak.
3. Use **Google Chrome** and allow the microphone. (Speech recognition uses Chrome's built-in service, so it needs internet; answers can always be typed too.)

**Things to try**

| Try this | Where |
|---|---|
| Start interview → pick **Marathi** → **"🌐 No, the app asks"** → the app asks every question in Marathi and fills the answers in, while you follow in English | Home |
| Same survey with **"🗣️ Yes, I will ask"**: the app stays silent, you ask, tap 🎤, and the resident's answer fills in | Home |
| At the end: one summary of every question and answer, read back once, then **confirm and submit**, and say **"next home"** | Interview |
| Create a survey by speaking: *"Create survey Electricity check, add question does your home have electricity yes or no"* | 🎤 button / Survey builder |
| See what was **said** next to what was **recorded**, with GPS, consent and photo, then Verify or Flag | ✅ Verify responses |
| Results per question, CSV / JSON export | 📊 Reports |
| Add an enumerator with a block, log in as them, and see that they only see their own block | 👥 People & privacy |
| Your logged-in devices, sign out other devices, change password | My account |

**Live demo:** the link and demo logins are in our submission notes (kept out of this public repo on purpose).

## The workflow

```
1. BUILD    Admin creates a survey: type or SPEAK each question; the app guesses
            the answer type (yes/no, number, list, date, choice, text).
            Translate into 12 languages (auto with Gemini, or by hand).
2. ASSIGN   Admin adds enumerators and supervisors and assigns each their
            blocks / wards / villages.
3. ASK      The enumerator logs in on a phone, picks the survey, block, the
            resident's language and answers "Do you speak the resident's language?":
              🗣️ Yes, I will ask   – the surveyor asks each question; the app stays
                                     silent, listens to the resident, fills it in
              🌐 No, the app asks  – the app asks every question in the resident's
                                     language and fills it in; the surveyor follows
                                     everything in their own language
              🙋 Resident alone    – no surveyor: the app asks, the resident speaks
4. CONSENT  Nothing is recorded until the resident agrees — by voice ("haan"),
            a tap, or a signature / thumb mark drawn on the screen.
            GPS location of the house is captured in the background.
5. CHECK    Unclear answers get ONE follow-up ("3 or 4?", "which year?").
            Consistency checks: females + males ≤ members; one age per member.
            Skip logic: "hours of water" is only asked if water is coming.
6. CONFIRM  All answers are read back aloud; the resident says yes or changes any.
            Optional photo of the house as proof of visit.
7. VERIFY   The supervisor of that block sees what was SAID next to what was
            RECORDED, plus GPS, consent and photo; corrects if needed (the
            original is kept) and marks Verified or Flagged.
8. REPORT   Per-question results, interviews per block, verified-only filter,
            CSV and JSON export for other government systems, print.
```

## Roles

| Role | Can do |
|---|---|
| **Admin** | Everything: surveys, people and their blocks, verification, reports, exports (with personal details if needed), privacy settings, audit log |
| **Supervisor** | Verify records and see reports **for their blocks only** |
| **Enumerator** | Run interviews **in their blocks only**; sees only their own records |

The first visit asks you to create the admin account (there is no default password).

## Works offline

- **Installable app (PWA):** "Install app" / "Add to Home screen" on Android.
- The app's screens and every survey are saved on the phone.
- An interview finished without network is **saved on the phone** and **uploads automatically** when the network returns (no duplicates, even if it is sent twice).
- Offline, answers are given by **tapping** (yes/no, options) or **typing**: taps and plain numbers are exact; other answers are kept as said and marked for the office to check.
- Note: the browser's speech recognition needs internet, so voice answers need network. Fully offline voice would need an on-device speech model (future work).

## Security and privacy

- **Logins** with scrypt-hashed passwords, lock after 5 wrong attempts, no default password.
- **Session management:** a login ends after 12 hours or 6 idle hours; at most 5 devices per person; every user can see their logged-in devices and sign one or all others out; an admin can sign a person out everywhere (lost phone, staff left).
- **Encryption at rest** (AES-256-GCM) for names, addresses, GPS, photos and consent. Set `DATA_KEY` in `.env` (see `.env.example`).
- **Access control on the server** for every route (role + assigned blocks), not just hidden buttons.
- **Consent required** before any record is saved.
- **Data retention:** the admin can set "wipe personal details of verified records after N days"; answers and block stay so reports still work. Runs daily.
- **Exports leave out personal details** unless an admin explicitly includes them. CSV is protected against spreadsheet formula injection.
- **Audit log** of logins, failed logins, user changes, saves, verifications, edits, exports and purges.

## Export for other systems

`GET /api/surveys/{id}/export.json` (admin or supervisor; add `?status=verified`, and `?personal=1` for admins) returns:

```json
{
  "format": "bolo-survey-export/v1",
  "survey": { "id": "water-supply", "questions": [{ "id": "tap_water", "type": "yesno", "label": "Tap water" }] },
  "records": [{
    "responseId": 12, "collectedAt": "2026-11-28 11:21:27", "status": "verified",
    "enumerator": { "id": 3, "name": "Sita Devi" }, "block": "W1", "language": "hi",
    "household": { "head": "…", "address": "…" }, "gps": { "lat": 25.3176, "lng": 82.9739, "accuracyM": 9 },
    "consent": { "method": "voice", "at": "…" }, "hasPhoto": true,
    "answers": { "tap_water": { "status": "clear", "value": true, "display": "Yes", "said": "haan aata hai", "clarified": false, "editedByOffice": false } }
  }]
}
```

`household` and `gps` appear only with `?personal=1`. CSV export (`export.csv`) has the same filters.

## Run everything by voice

Tap the orange 🎙️ button (on every page) and speak. One sentence can hold several commands:

> “Create a new survey Water check, add first question is water coming in your tap, yes or no, add second question what was the last date water came, date type, and take the survey in Hindi with surveyor.”

The survey is created, saved, opened and started. In surveyor mode it first asks the **household head's name** and **address**, then the questions. After the resident confirms (“yes, all correct”), say **“next home”** (or “अगला घर”) and the next household starts.

| Say | Does |
|---|---|
| create a new survey *name* / नया सर्वे *name* | starts a new survey |
| add question *…* (+ “yes or no”, “date type”, “number type”, “options A, B, C”) / सवाल जोड़ो *…* | adds a question (type is guessed if not said) |
| save | saves (and auto-translates with Gemini) |
| take / start the *name* survey in *language* with surveyor / *name* survey शुरू करो | opens and starts the interview |
| next home / अगला घर | next household |
| open reports for *name* · show verification · go home · help | navigation |

## Languages

English, हिंदी Hindi, मराठी Marathi, ગુજરાતી Gujarati, বাংলা Bengali, ಕನ್ನಡ Kannada, తెలుగు Telugu, ଓଡ଼ିଆ Odia, ਪੰਜਾਬੀ Punjabi, മലയാളം Malayalam, অসমীয়া Assamese, اردو Urdu (right-to-left).
Both starter surveys (Household census, Water supply) are fully written in all 12. The translations should be reviewed by native speakers before field use. Bhojpuri speakers can use Hindi (there is no separate Bhojpuri speech-recognition language in browsers).

**Without an API key:** numbers in every script (४, ৫, ୫, ੬, ൭, ۶…) and number words, yes/no words, dates ("15 July 2026", "15/07/2026", "१५ जुलै २०२६", "kal", "परसों", "کل"), choices by label or keyword, in all 12 languages.
**With Gemini:** much better understanding of free-form answers, plus auto-translation of new questions.

## Run it

### With Docker (recommended)

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome**. **No API key needed.** For AI understanding and auto-translate:

```bash
cp .env.example .env      # put your key in GEMINI_API_KEY (free: https://aistudio.google.com)
docker compose up --build
```

### Without Docker (development, Node.js 22.13+)

```bash
cd backend && npm install && npm start       # API on http://localhost:4000
cd frontend && npm install && npm run dev    # app on http://localhost:3000
```

Tests: `cd backend && npm test`

## Deploy on a server (HTTPS)

Voice, GPS and "install app" need HTTPS. On any Linux server with Docker (1 GB RAM + swap is enough):

```bash
git clone <this repo> bolo-survey && cd bolo-survey
cp .env.example .env    # set DOMAIN, DATA_KEY (openssl rand -base64 32), GEMINI_API_KEY
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Caddy ([Caddyfile](Caddyfile)) gets a free HTTPS certificate for `DOMAIN`. No domain? Use the server IP: `DOMAIN=203-0-113-10.sslip.io`.
Only ports 80/443 are public; the API and database stay inside Docker. Data lives in the `survey-data` volume: back it up together with `DATA_KEY`.

### Free demo link: Vercel (frontend) + Render (backend)

1. **Render:** New → Blueprint → this repo. [render.yaml](render.yaml) sets up the API (root `backend`, Node 22+, free plan).
   In the dashboard, fill `GEMINI_API_KEY` (optional), `DEMO_ADMIN_USER` and `DEMO_ADMIN_PASSWORD`. `DATA_KEY` is generated for you.
2. **Vercel:** New Project → this repo, root directory `frontend`, environment `BACKEND_URL=https://<your-render-service>.onrender.com`.

Limits of the free plans: the API sleeps after 15 idle minutes (the first request then takes about a minute), and its disk is wiped on every sleep or restart.
So the demo database starts fresh each time; the demo admin is re-created automatically so the app always opens at the login screen. For real use, deploy with Docker as above.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | Next.js (React), mobile-first |
| Backend | Node.js + Express |
| Speech-to-text | Browser Web Speech API (`hi-IN`, `mr-IN`, `gu-IN`, `bn-IN`, `kn-IN`, `te-IN`, `en-IN`), free, no key |
| Text-to-speech | The phone's own voice (`speechSynthesis`) when it has one; otherwise **Gemini TTS** in all 12 languages (questions are generated once and cached; read-backs with answers are never stored). Without a key or internet, questions are shown on screen. |
| Understanding answers | Google Gemini (optional) → offline rules fallback |
| Consistency checks | Deterministic, run after either engine |
| Database | SQLite (Node's built-in `node:sqlite`) |
| Packaging | Docker Compose |

## Project structure

```
backend/src/
  server.js       API: surveys, interpret, responses, verification, reports, CSV, translate, draft-question
  languages.js    7 languages: number words, yes/no, months, follow-up messages
  rules.js        Offline interpreter for every answer type
  constraints.js  Consistency checks + skip logic
  gemini.js       Gemini: interpret, translate, draft a question from speech
  draft.js        Offline guess of the answer type for a spoken question
  report.js       Report + CSV
  seed.js         Starter surveys (7 languages)
  db.js           SQLite storage
frontend/app/
  page.js               Home: pick survey, language, mode
  survey/page.js        The voice interview
  builder/              Survey builder (type or speak questions)
  responses/page.js     Verification
  reports/page.js       Reports
```

## Built with Wispr Flow

> TODO (team): describe truthfully how you used Wispr Flow while building, for example which prompts, commit messages or docs you dictated.
