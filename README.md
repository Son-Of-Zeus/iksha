# Iksha

Iksha is an Indian-language and English eye-gaze AAC communicator. A person gaze-types short romanized initials on a grouped keyboard. Iksha expands those keys into full sentences in 10 Indian languages plus English, ranks the best matches, and speaks the chosen sentence aloud.

Track: Open Initiative, Sarvam Year-End Hackathon.

## What it does

1. The conversation partner's speech is captured with a push-to-listen button and transcribed by Saaras.
2. The user enters initials, or a spelled hint word after a miss, with webcam gaze dwell (WebGazer.js) or the physical keyboard.
3. `sarvam-105b-conversations` proposes 8-10 candidate sentences from the keys plus partner context, earlier replies, and personal vocabulary.
4. An Indic phonetic filter keeps candidates whose romanization matches the keys, allowing fuzzy spellings such as t/th/d.
5. Sarvam Prism ranks the survivors in one choice call. Only the top 3 candidates are shown.
6. Selecting a candidate speaks it with Sarvam's TTS model and adds it to Already said.

Mayura / Translate is not part of v1. There is no mouse-dwell cursor mode. Gaze dwell works on the on-screen keyboard, and the physical keyboard can type the same keys.

## Architecture

```
Push-to-listen mic -> POST /api/stt -> Saaras -> Partner context
WebGazer grouped dwell grid + physical keyboard -> Keys
Personal vocabulary + Already said -------------+
                                                v
                         POST /api/expand
                         sarvam-105b-conversations (8-10 candidates)
                         Indic phonetic key filter
                         sarvam-prism choice reranker
                         top 3 candidates
                                                v
                         3 dwell cards -> POST /api/tts -> Sarvam TTS -> speaker
```

The expansion step sits behind an `ExpansionProvider` interface so a later `sarvam-30b` LoRA provider can be added without changing the routes.


## Languages

The language button opens a gaze-friendly grid. Supported languages:

| Language | Native name | Sarvam code | Code-mixed hint |
| --- | --- | --- | --- |
| Hindi | हिन्दी | `hi-IN` | Hinglish (also a separate mode) |
| Tamil | தமிழ் | `ta-IN` | Tanglish (also a separate mode) |
| Telugu | తెలుగు | `te-IN` | Tenglish |
| Kannada | ಕನ್ನಡ | `kn-IN` | Kanglish |
| Malayalam | മലയാളം | `ml-IN` | Manglish |
| Bengali | বাংলা | `bn-IN` | Bonglish |
| Marathi | मराठी | `mr-IN` | Minglish |
| Gujarati | ગુજરાતી | `gu-IN` | Gujlish |
| Punjabi | ਪੰਜਾਬੀ | `pa-IN` | Punglish |
| Odia | ଓଡ଼ିଆ | `od-IN` | |
| English | English | `en-IN` | |

Sarvam uses `od-IN` for Odia. If `POST /api/stt` receives `or-IN`, it is mapped to `od-IN`. When no `language_code` is sent, Saaras auto-detects the partner's language (`unknown`).

## Local setup

Python 3.11+ and Node 20+ are required.

```bash
cp .env.example .env
# Put your key in SARVAM_API_KEY.
# Set SARVAM_TTS_MODEL to the TTS model you want to call.
```

Backend:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Frontend, in another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to http://localhost:8000.

If `SARVAM_API_KEY` is missing, Sarvam routes return HTTP 503.

## Deploy to Vercel

Use the repository root as the Vercel project directory. The build serves
`frontend/dist` and sends `/api/*` requests to FastAPI through `api/index.py`.

1. Run `vercel link` from the repository root and select the project.
2. Set `SARVAM_API_KEY` as a production secret in Vercel. Set
   `SARVAM_TTS_MODEL` to the model available to your account.
3. Connect the GitHub repository in Vercel and set the production branch to `main`.
   Push to `main` to deploy. After a change to environment variables,
   redeploy from Vercel or run `vercel deploy --prod`.
4. Open `/api/health` on the production site. Check that
   `api_key_configured` and `tts_configured` are both true.

The health check confirms that settings exist. It does not call Sarvam.
Anyone with access to the API can use your Sarvam credits.

## Keyboard

Select **Calibrate gaze** and allow camera access. Follow the gold dot without clicking.
It moves across the nine group and action keys, then the six letter and Back positions.
Keep following the gold dot for nine accuracy checks on both layouts.
The app checks five predictions per target and corrects a consistent offset only if it helps.
At least seven targets must match to enable gaze typing. If fewer match, adjust your position
and select **Restart**. Select **Cancel** to use clicks or the physical keyboard.
Check that the blue tracking dot follows your gaze across several keys. This preview cannot type.
Select **Done** to start typing or **Restart** to repeat calibration.
Recalibrate after moving the camera or resizing the window. Hold your gaze on a key until its bar fills (900 ms by default).
Use **Settings** to change the dwell time or partner context. Use the language button in the header to change languages.

Try **FGHIJ → H → FGHIJ → I**. The display should show `hi`. Select **Delete** to get `h`.
You can also click the keys. This test needs no API key.
Choose **More → Expand** to request suggestions or **More → Phrases** for quick replies.

### Ask a question back

With Hindi selected, enter “How are you?” in the Partner field. Type `mth` and select
**More → Expand**. Choose “मैं ठीक हूँ” if offered. When playback starts, the Partner field clears.
Type `akh` for “आप कैसे हैं?” and expand again. The app accepts `a k h` too.
Use **More → Spell word** for a single complete word such as `paani`.
Only the most recent reply provides context for a follow-up. A new Partner message starts a fresh turn.
**Reset turn** clears the Partner field and spoken history.

### Hindi and Hinglish example

Select Hindi from the language picker. In **Settings**, use **Push to listen** to record “क्या चाहिए?” and stop the recording.
Check the partner transcript. Return to **Keyboard**, enter `m p c` with spaces, then choose **More → Expand**.
Select “मुझे पानी चाहिए” if it appears. Check the audio and **Already said** in Settings.
For a second run, reset the turn and choose Hinglish. Use `m w c` for “मुझे water चाहिए”.
Both modes use Hindi speech. Hinglish allows English words in Latin script. Suggestions can vary.

### Physical keyboard

- `a`-`z` add letters
- `Space` separates initials or finishes a spelled hint word
- `Backspace` deletes
- `Escape` clears the key sequence
- `1`, `2`, `3` speak the matching candidate

**More → Spell word** starts a new word in the key sequence so a full word can be typed, for example `m paani c`.

## Tests

```bash
cd backend
.venv/bin/python -m pytest -q
cd ../frontend
npm run build
```

## API

- `GET /api/health`
- `POST /api/stt` accepts a multipart `file` and an optional `language_code`. It calls Saaras v4 in transcribe mode and returns the transcript, request ID, and detected language details. The REST limit is 30 seconds. [Sarvam STT API reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe)
- `POST /api/expand` -> `POST https://api.sarvam.ai/v2/chat/completions` then `POST https://api.sarvam.ai/v2/systemone`
- `POST /api/tts` -> `POST https://api.sarvam.ai/text-to-speech`

Sarvam requests authenticate with the `api-subscription-key` header. The key stays on the server.
