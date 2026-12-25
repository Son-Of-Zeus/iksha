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
  reranker: 'prism' | 'generator_order' | 'skipped'
  reranker_fallback: boolean
  filter_fallback: boolean
  demo: boolean
}

export interface QuickPhrase {
  id: string
  native: string
  roman: string
}
