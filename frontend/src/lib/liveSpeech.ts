import type { LanguageMode, SttResponse } from './types'

type Transcript = Pick<SttResponse, 'transcript' | 'language_code'>

// MediaRecorder runs alongside this stream so a lost socket never loses the clip.
export function startLiveSpeech(
  stream: MediaStream,
  language: LanguageMode,
  preview: (words: string, code: string) => void,
  unavailable: () => void,
) {
  let context: AudioContext | undefined
  let socket: WebSocket | undefined
  let processor: AudioWorkletNode | undefined
  let stopping = false
  let closed = false
  let timer: number | undefined
  const pending: Int16Array<ArrayBuffer>[] = []
  let resolveResult: (value: Transcript | null) => void
  const result = new Promise<Transcript | null>((resolve) => { resolveResult = resolve })

  function releaseAudio() {
    processor?.disconnect()
    if (context) void context.close()
    context = undefined
  }

  function close(value: Transcript | null = null) {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    releaseAudio()
    socket?.close()
    if (!stopping) unavailable()
    resolveResult(value)
  }

  async function start() {
    context = new AudioContext({ sampleRate: 16000 })
    const source = context.createMediaStreamSource(stream)
    await Promise.all([context.resume(), context.audioWorklet.addModule('/mic-processor.js')])
    if (closed || stopping) return
    const node = new AudioWorkletNode(context, 'iksha-mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' })
    processor = node
    node.onprocessorerror = () => close()
    const url = new URL('/api/stt/live', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('display_language', language)
    const ws = new WebSocket(url)
    socket = ws
    let drained = false
    ws.onopen = () => {
      if (closed) return
      for (const frame of pending) ws.send(frame)
      pending.length = 0
      if (drained) ws.send('stop')
    }
    ws.onerror = ws.onclose = () => close()
    ws.onmessage = ({ data }) => {
      if (closed) return
      try {
        const message = JSON.parse(data)
        if (typeof message.preview === 'string') preview(message.preview, message.language_code)
        else if (stopping && typeof message.transcript === 'string') close(message)
        else close()
      } catch {
        close()
      }
    }
    node.port.onmessage = ({ data }) => {
      if (closed) return
      if (data === null) {
        drained = true
        releaseAudio()
        if (ws.readyState === WebSocket.OPEN) ws.send('stop')
      } else if (ws.readyState === WebSocket.OPEN) ws.send(data)
      else pending.push(data)
    }
    source.connect(node)
  }

  void start().catch(() => close())
  return {
    finish() {
      stopping = true
      if (!processor) close()
      if (!closed) {
        processor?.port.postMessage('flush')
        timer = window.setTimeout(() => close(), 12000)
      }
      return result
    },
    cancel() {
      stopping = true
      close()
    },
  }
}
