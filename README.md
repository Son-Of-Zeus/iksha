# Iksha

Iksha is an Indian-language and English eye-gaze AAC communicator. A person gaze-types short romanized initials on a 26-key keyboard. Iksha expands those keys into full sentences in 10 Indian languages plus English, ranks the best matches, and speaks the chosen sentence aloud.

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
WebGazer 26-key dwell grid + physical keyboard -> Keys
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

## Keyboard

- `a`-`z` add letters
- `Space` separates initials or finishes a spelled hint word
- `Backspace` deletes
- `Escape` clears the key sequence
- `1`, `2`, `3` speak the matching candidate

Spell Word Hint starts a new word in the key sequence so a full word can be typed, for example `m paani c`.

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
