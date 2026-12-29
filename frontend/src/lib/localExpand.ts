import { Wllama } from '@wllama/wllama'
import wasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url'
import { grammarFor, matchesKeys, parseLocalKeys, promptFor } from './localExpandCore'
import type { ExpandResponse, LanguageMode } from './types'

export { grammarFor, matchesKeys, parseLocalKeys, promptFor }

export const LOCAL_MODEL_REPO = 'Son-Of-Zeus/iksha-local'
export const LOCAL_MODEL_FILE = 'iksha-en-Q4_K_M.gguf'
export const LOCAL_MODEL_URL = `https://huggingface.co/${LOCAL_MODEL_REPO}/resolve/main/${LOCAL_MODEL_FILE}`
// Chrome stores this origin's copy in OPFS under cache/<sha1(LOCAL_MODEL_URL)>_iksha-en-Q4_K_M.gguf
export const LOCAL_MODEL_CACHE_FILE = '47d5034173bba462d1520b58f539ef98700b5bff_iksha-en-Q4_K_M.gguf'
const MODEL_BYTES = 1547741184

export type ExpandMode = 'hosted' | 'local'

type GpuAdapter = {
  info?: { description?: string; isFallbackAdapter?: boolean }
}

let model: Wllama | undefined
let loading: Promise<void> | undefined
let download: AbortController | undefined
type LoadStatus = (text: string, percent: number) => void

async function loadModel(status: LoadStatus, signal: AbortSignal): Promise<void> {
  const gpuApi = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<GpuAdapter | null> } }).gpu
  const gpu = await gpuApi?.requestAdapter()
  if (!gpu || gpu.info?.isFallbackAdapter || /swiftshader/i.test(gpu.info?.description || '')) {
    throw Error('Hardware WebGPU unavailable. Use Chrome with graphics acceleration enabled.')
  }
  if (!('Suspending' in WebAssembly)) throw Error('This browser lacks WebAssembly JSPI. Try current Chrome.')

  let offload = ''
  const log = (...args: unknown[]) => {
    const msg = args.join(' ')
    const match = msg.match(/offloaded (\d+)\/(\d+) layers/i)
    if (match) offload = match[1] + '/' + match[2]
  }

  const next = new Wllama(
    { default: wasmUrl },
    { logger: { debug: log, log, warn: log, error: console.error }, allowOffline: true },
  )
  for (const file of await next.cacheManager.list()) {
    const canonical =
      file.name === LOCAL_MODEL_CACHE_FILE &&
      file.metadata.originalURL === LOCAL_MODEL_URL &&
      file.size === MODEL_BYTES
    if (!canonical) await next.cacheManager.delete(file.name)
  }
  const cached = (await next.modelManager.getModels()).find((item) => item.url === LOCAL_MODEL_URL)
  const readyCache = Boolean(cached && cached.size === MODEL_BYTES)
  signal.throwIfAborted()
  status(readyCache ? 'Loading cached model…' : 'Downloading local model…', readyCache ? 100 : 0)
  await next.loadModelFromUrl(LOCAL_MODEL_URL, {
    useCache: true,
    signal,
    connections: 1,
    progressCallback: ({ loaded }) => {
      const percent = Math.min(100, Math.floor(loaded * 100 / MODEL_BYTES))
      if (percent < 100) status('Downloading local model…', percent)
      else status(readyCache ? 'Loading cached model…' : 'Loading GPU layers…', 100)
    },
    n_ctx: 1536,
    n_batch: 512,
    n_ubatch: 256,
    n_parallel: 3,
    n_threads: 2,
    n_gpu_layers: 99,
    flash_attn: false,
  })
  const stored = (await next.modelManager.getModels()).find((item) => item.url === LOCAL_MODEL_URL)
  if (!stored || stored.size !== MODEL_BYTES) {
    await next.exit()
    throw Error('Incomplete model file.')
  }
  if (!offload || offload.startsWith('0/')) {
    await next.exit()
    throw Error('GPU offload could not be verified.')
  }
  if (signal.aborted) {
    await next.exit()
    return
  }
  model = next
}

export async function ensureLocalModel(status: LoadStatus = () => {}): Promise<void> {
  if (model) return
  if (!loading) {
    download = new AbortController()
    const { signal } = download
    loading = loadModel(status, signal).catch((error: unknown) => {
      if (!signal.aborted) {
        loading = undefined
        model = undefined
      }
      throw error
    })
  }
  await loading
}

export async function unloadLocalModel(): Promise<void> {
  download?.abort()
  download = undefined
  const current = model
  model = undefined
  loading = undefined
  if (current) await current.exit()
}

export async function expandLocal(input: {
  keys: string
  partner: string
  alreadySaid: string[]
  vocabulary: string[]
  language: LanguageMode
  status?: (text: string) => void
}): Promise<ExpandResponse> {
  if (input.language !== 'english') {
    throw Error('The local trained model is English-only. Switch the language to English.')
  }
  const tokens = parseLocalKeys(input.keys)
  await ensureLocalModel(input.status)
  if (!model) throw Error('Local model is not loaded.')
  input.status?.('Generating English suggestions…')
  const prompt = promptFor({
    partner: input.partner,
    alreadySaid: input.alreadySaid,
    keys: tokens,
    vocabulary: input.vocabulary,
  })
  const grammar = grammarFor(tokens)
  const attempts = await Promise.all(
    [0, 1, 2].map(async (index) => {
      const result = await model!.createCompletion({
        prompt,
        grammar,
        temperature: index === 0 ? 0 : 0.9,
        seed: 42 + index,
        top_k: 40,
        top_p: 0.95,
        min_p: 0,
        penalty_repeat: 1.05,
        penalty_last_n: 512,
        max_tokens: 64,
      })
      return result.choices[0]?.text.trim() || ''
    }),
  )
  const seen = new Set<string>()
  const candidates = []
  for (const text of attempts) {
    const key = text.toLowerCase()
    if (!text || seen.has(key) || !matchesKeys(text, tokens)) continue
    seen.add(key)
    candidates.push({
      native_text: text,
      romanized_text: text,
      english_gloss: text,
      confidence: null,
      filter_score: null,
    })
  }
  if (!candidates.length) throw Error('No complete matches. Try again.')
  return { candidates, provider: 'local-gguf', reranker: 'skipped', filter_fallback: false }
}
