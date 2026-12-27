import type { LanguageMode } from './types'

export interface Conversation {
  partnerLanguage?: LanguageMode
  partner: string
  alreadySaid: string[]
}

export function emptyConversation(): Conversation {
  return { partner: '', alreadySaid: [] }
}

export function afterSpeech(current: Conversation, requested: Conversation, text: string): Conversation {
  // A new transcript or a reset can arrive while audio is loading.
  if (current !== requested) return current
  return { ...current, partner: '', alreadySaid: [...current.alreadySaid, text] }
}

export function expansionInput(turn: Conversation, draft: string, spelledFirstWord: boolean) {
  const keys = draft.trim()
  return {
    keys: !spelledFirstWord && /^[a-z]+$/i.test(keys) ? [...keys].join(' ') : keys,
    partner: turn.partner,
    // Keep the transcript for the user, but only give the model the last
    // utterance as background when continuing without a new partner prompt.
    alreadySaid: turn.partner.trim() ? [] : turn.alreadySaid.slice(-1),
  }
}
