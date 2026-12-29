# Iksha

[Live Iksha](https://iksha-psi.vercel.app/) · [Watch the demo](https://youtu.be/nE3fqwSyO-U) · [Calibrate gaze](#calibrate-gaze) · [Developer guide](#developer-guide)

Iksha is an augmentative and alternative communication (AAC) app for people who use eye gaze or a keyboard to communicate. Enter the first letter of each word. Iksha suggests up to three sentences in 10 Indian languages and English. Select one to speak it aloud.

Each time you open Iksha, choose a suggestion model. Hosted API is the default on your first visit. You can also select a local model that downloads once from [Hugging Face](https://huggingface.co/Son-Of-Zeus/iksha-local) and then runs in the browser. The current local file is an English proof of concept. The same local path can be extended to the other Iksha languages. See [the training notes](training/README.md).

## Fine-tuning

English was the proof of concept for on-device suggestions. We started from [Sarvam-1](https://huggingface.co/sarvamai/sarvam-1) and compared LoRA with full fine-tuning on the same 500 validation examples. Full fine-tuning beat LoRA: V1 LoRA matched 2.4% of sentences exactly and followed every key on 8.4% of prompts, while V1 full fine-tuning reached 6.4% and 19.4%. The later V2 full fine-tune reached 7.2% and 23.4%.

The full English run was quantized to Q4_K_M and published at [https://huggingface.co/Son-Of-Zeus/iksha-local](https://huggingface.co/Son-Of-Zeus/iksha-local). Other app languages can be added later with the same local-model path. The [training notes](training/README.md) have the full comparison.

## How to use Iksha

### Try your first reply

You can start with a mouse or physical keyboard. You only need the camera for gaze typing.

1. Open Iksha, select **Hosted API**, and turn on your speakers. Use the language button at the top to select **Hindi**.
2. Enter `m p c` for *mujhe paani chahiye* (“I want water”). You can also type `mpc`.
3. Select **More → Expand**. Read the suggestions before you select one.
4. Select **मुझे पानी चाहिए** if it appears. Iksha speaks the sentence and clears the letters.

If no suggestion fits, select **Back to keyboard** to edit your letters. To speak a ready-made reply without typing, select **More → Phrases**, then select a phrase.

### Use the local model

1. Open Iksha or go to **Settings**.
2. Select **Local model**. The first time, Chrome downloads `iksha-en-Q4_K_M.gguf` (1.55 GB) once from Hugging Face and stores it in this site’s browser cache. Later visits reuse that same file.
3. Wait for the download to reach 100% and the model to load. Iksha selects English automatically. You can switch to **Hosted API** while you wait or if the download fails.
4. Enter initials and select **More → Expand**. Suggestions stay on this device.
5. Select **Hosted API** to return to the default Sarvam suggestions.

Speech and partner transcription still use the hosted Sarvam APIs. Hosted mode still supports all of the languages in the picker.

### Calibrate gaze

Calibration teaches Iksha where you are looking. Set the window size first. Sit in a comfortable position with your face in view of the camera.

1. Select **Calibrate gaze** and allow camera access.
2. Keep your head still. Look at the **gold dot** until it moves. Follow it without clicking.
3. Follow the dot across nine positions on the main keyboard and six on the letter keyboard.
4. Keep following the dot for **nine accuracy checks** across both layouts.
5. Check the score. You need **at least 7 of 9 matches**. If you get fewer, adjust your position and select **Restart**. Select **Cancel** to continue with a mouse or keyboard.
6. In the preview, look at several keys. Check that the blue dot follows your gaze and the correct key bar fills. The preview cannot type.
7. Select **Done** to start typing. If the wrong bars fill, select **Restart**.

### Type with your eyes

Look at a key until its bar fills. This time is called *dwell time*. First select a group, then select a letter.

| To do this | Select these keys |
| --- | --- |
| Type `hi` | **FGHIJ → H**, then **FGHIJ → I** |
| Return from a group without typing | **Back** |
| Remove the last character | **Delete** |
| Separate initials | **Space** |
| Clear the draft | **More → Clear all → Clear all text** |
| Get suggestions | **More → Expand** |

Use **Pause gaze** to take a break. Select **Resume gaze** to continue. Gaze selection is off in **Settings**. Use a mouse or ask a partner to change settings.

### Fix gaze tracking

| What you see | What to do |
| --- | --- |
| **Camera off** | Allow camera access for this site in your browser. Reload the page. |
| **Eyes not detected** | Face the camera. Make sure both eyes are visible and your face is well lit. |
| The wrong key fills | Select **Recalibrate**. Repeat calibration if you move the camera, change position, or resize the window. |
| Keys activate too soon or too slowly | Open **Settings → Dwell**. Increase the time to prevent accidental selections. Decrease it to select faster. The default is 900 ms. The range is 600–1,500 ms. |

### Reply to a partner

1. Select your language. On the home screen, select **Push to talk** and allow microphone access.
2. The header shows words in the spoken language as Sarvam detects them. Select **Stop** to finish. Recording stops automatically after 29 seconds. If the languages differ, Iksha translates the final text after recording stops.
3. Check the voice language and the question. To correct the text, open **Settings → Partner · next reply only**.
4. Enter your initials and select **More → Expand**, or choose a quick phrase.
5. Select a reply in your language. Iksha speaks it in the detected language and saves your original reply in **Already said**.

Iksha keeps the voice language for follow-up replies. A new recording or **Settings → Reset turn** clears it. You can also type a question in Settings. Without a recorded language, Iksha speaks in your selected language.

For example, enter “How are you?” as the partner message. With Hindi selected, try `mth` for “मैं ठीक हूँ” (“I am fine”). Then try `akh` for “आप कैसे हैं?” (“How are you?”).

For a follow-up, Iksha uses only your last spoken reply as context. A new partner message takes its place. Select **Settings → Reset turn** to clear the partner message and spoken history.

### Improve suggestions

- **Spell a word.** Enter `m`, select **More → Spell word**, type `paani`, press **Space**, then type `c`. Expand `m paani c` to give Iksha a clearer hint.
- **Mix languages.** Select Hinglish and try `m w c` for “मुझे water चाहिए”. Hinglish and Tanglish support English words in Hindi and Tamil sentences.
- **Add familiar words.** Open **Settings → Personal vocabulary**. Enter a name or place and select **Add**. Select **Remove** to delete it. Iksha sends these words with every request for suggestions.

### Physical keyboard shortcuts

| Key | Action |
| --- | --- |
| `A`–`Z` | Enter a letter. |
| `Space` | Separate initials or finish a spelled word. |
| `Backspace` | Delete the last character. |
| `Escape` | Leave suggestions or phrases. On the keyboard, clear the draft. |
| `1`, `2`, `3` | Speak the corresponding suggestion. |

## Developer guide

Iksha is an augmentative and alternative communication (AAC) project for the Open Initiative track of the Sarvam Year-End Hackathon.

### How it works

1. Saaras transcribes the recording and detects the language. Iksha uses Sarvam Translate to translate the question into your language if needed.
2. The user enters initials, or a spelled hint word after a miss, with webcam gaze dwell (WebGazer.js) or the physical keyboard.
3. By default, `sarvam-105b-conversations` proposes 8-10 candidate sentences from the keys plus partner context, earlier replies, and personal vocabulary. Settings → Local model instead downloads the Q4_K_M GGUF from [Son-Of-Zeus/iksha-local](https://huggingface.co/Son-Of-Zeus/iksha-local), caches it in the browser, and generates up to 3 suggestions on the device. The published local file is an English proof of concept. The same local-model path can be extended to the other Iksha languages.
4. An Indic phonetic filter keeps candidates whose romanization matches the keys, allowing fuzzy spellings such as t/th/d. Local mode uses English grammar constraints instead of that hosted filter.
5. Sarvam Prism ranks the survivors in one choice call. Only the top 3 candidates are shown.
6. Iksha uses Sarvam Translate to translate the selected reply if needed. Sarvam TTS speaks it in the partner’s language.

There is no mouse-dwell cursor mode. Gaze dwell works on the on-screen keyboard, and the physical keyboard can type the same keys.

### Architecture

```
Push to talk -> WebSocket /api/stt/live -> Saaras -> Sarvam Translate if needed -> Partner context
WebGazer grouped dwell grid + physical keyboard -> Keys
Personal vocabulary + Already said -------------+
                                                v
                         Settings: Hosted API (default) or Local model
                         Hosted: POST /api/expand
                         sarvam-105b-conversations (8-10 candidates)
                         Indic phonetic key filter
                         sarvam-prism choice reranker
                         Local: Hugging Face GGUF → browser cache → WebGPU
                         top 3 candidates
                                                v
                         3 dwell cards -> POST /api/tts -> Sarvam Translate if needed -> Sarvam TTS -> speaker
```

The expansion step sits behind an `ExpansionProvider` interface so a later `sarvam-30b` LoRA provider can be added without changing the routes.

### Language codes

The language picker supports these languages.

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

### Local setup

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

Local model mode needs Chrome with WebGPU. The first local run downloads the GGUF once from `https://huggingface.co/Son-Of-Zeus/iksha-local/resolve/main/iksha-en-Q4_K_M.gguf` and stores it in this site’s browser cache. Later local runs reuse that cache. The current trained file is an English proof of concept and can be extended to the other app languages.

If `SARVAM_API_KEY` is missing, Sarvam routes return HTTP 503.

### Deploy to Vercel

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

### Tests

```bash
cd backend
.venv/bin/python -m pytest -q
cd ../frontend
node --test tests/*.test.mjs
npm run build
```

### API

- `GET /api/health`
- `WebSocket /api/stt/live?display_language=hindi` sends 16 kHz mono PCM (linear16) through FastAPI to [Saaras v4 realtime](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming). Each preview replaces the previous text. The client sends `stop` to request the final transcript and translation. The server holds the API key. Enable WebSocket upgrades on the proxy. If streaming fails, the browser sends the recorded clip to `POST /api/stt` after Stop. Only Sarvam transcribes and synthesizes speech. The browser records and plays audio.
- `POST /api/stt` accepts a multipart `file` and an optional `language_code`. It calls Saaras v4 in transcribe mode and returns the transcript, request ID, and detected language details. The REST limit is 30 seconds. [Sarvam STT API reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe)
- `POST /api/expand` -> `POST https://api.sarvam.ai/v2/chat/completions` then `POST https://api.sarvam.ai/v2/systemone`
- `POST /api/stt` with `display_language` and `POST /api/tts` with `target_language` use [Sarvam Translate](https://docs.sarvam.ai/api-reference/text/translate-text) when language codes differ. Both fields accept Iksha language modes. The STT response keeps the detected language code. Iksha limits each translation to 1,000 characters.
- `POST /api/tts` -> `POST https://api.sarvam.ai/text-to-speech`

Sarvam requests authenticate with the `api-subscription-key` header. The key stays on the server.
