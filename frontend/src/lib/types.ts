export type LanguageMode = 'hindi' | 'tamil' | 'english' | 'hinglish' | 'tanglish'

export interface Candidate {
  native_text: string
  romanized_text: string
  english_gloss: string
  confidence: number | null
  filter_score: number | null
}

export interface ExpandResponse {
  candidates: Candidate[]
  provider: string
  reranker: 'prism' | 'skipped'
  filter_fallback: boolean
}

export interface SttResponse {
  transcript: string
  request_id: string | null
  language_code: string | null
  language_probability: number | null
}

export interface QuickPhrase {
  id: string
  native: string
  roman: string
}
