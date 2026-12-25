import type { ExpandResponse, LanguageMode } from './types'

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string }
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // ignore parse errors
  }
  return 'Request failed (' + response.status + ')'
}

export async function expandKeys(input: {
  keys: string
  partner: string
  alreadySaid: string[]
  vocabulary: string[]
  language: LanguageMode
}): Promise<ExpandResponse> {
  const response = await fetch('/api/expand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      keys: input.keys,
      partner: input.partner,
      already_said: input.alreadySaid,
      vocabulary: input.vocabulary,
      language: input.language,
    }),
  })
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as ExpandResponse
}

export async function transcribePartner(blob: Blob): Promise<{ transcript: string; language_code: string | null }> {
  const form = new FormData()
  const extension = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'mp4' : 'webm'
  form.append('file', blob, 'partner.' + extension)
  const response = await fetch('/api/stt', { method: 'POST', body: form })
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as { transcript: string; language_code: string | null }
}

export async function speakText(text: string, language: LanguageMode): Promise<void> {
  const response = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  })
  if (!response.ok) throw new Error(await readError(response))
  const body = (await response.json()) as { audio_base64: string; mime_type: string }
  const audio = new Audio('data:' + body.mime_type + ';base64,' + body.audio_base64)
  await audio.play()
}
