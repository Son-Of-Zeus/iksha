import type { ExpandResponse, LanguageMode, SttResponse } from './types'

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

export async function transcribePartner(blob: Blob, language: LanguageMode): Promise<SttResponse> {
  if (!blob.size) throw new Error('No audio was recorded. Try again.')
  const mimeType = blob.type.split(';')[0]
  const extensions: Record<string, string> = {
    'audio/ogg': 'ogg',
    'audio/mp4': 'mp4',
    'audio/webm': 'webm',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
  }
  const extension = extensions[mimeType]
  if (!extension) throw new Error('This browser recorded audio in an unsupported format.')

  const form = new FormData()
  form.append('display_language', language)
  form.append('file', new Blob([blob], { type: 'audio/' + extension }), 'partner.' + extension)
  const response = await fetch('/api/stt', { method: 'POST', body: form })
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as SttResponse
}

export async function speakText(text: string, language: LanguageMode, targetLanguage?: LanguageMode): Promise<void> {
  const response = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language, target_language: targetLanguage }),
  })
  if (!response.ok) throw new Error(await readError(response))
  const body = (await response.json()) as { audio_base64: string; mime_type: string }
  const audio = new Audio('data:' + body.mime_type + ';base64,' + body.audio_base64)
  await audio.play()
}
