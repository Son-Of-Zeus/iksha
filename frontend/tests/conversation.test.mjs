import test from 'node:test'
import assert from 'node:assert/strict'
import { afterSpeech, emptyConversation, expansionInput } from '../src/lib/conversation.ts'

test('mth answers the partner and akh starts a follow-up', () => {
  const turn = { ...emptyConversation(), partner: 'How are you?' }
  const first = expansionInput(turn, 'mth', false)
  assert.deepEqual(first, { keys: 'm t h', partner: 'How are you?', alreadySaid: [] })
  // Requesting suggestions, including a retry, must not consume the question.
  assert.deepEqual(expansionInput(turn, 'm t h', false), first)
  const next = afterSpeech(turn, turn, 'मैं ठीक हूँ')
  const followup = expansionInput(next, 'akh', false)
  assert.deepEqual(followup, { keys: 'a k h', partner: '', alreadySaid: ['मैं ठीक हूँ'] })
  assert.deepEqual(expansionInput(next, 'a k h', false), followup)
  const fresh = { ...next, partner: 'Are you hungry?' }
  assert.deepEqual(expansionInput(fresh, 'yes', false).alreadySaid, [])
  assert.equal(afterSpeech(fresh, turn, 'Late audio'), fresh)
})

test('spelled hints remain intact', () => {
  const turn = emptyConversation()
  assert.equal(expansionInput(turn, 'paani ', true).keys, 'paani')
  assert.equal(expansionInput(turn, 'm paani c', false).keys, 'm paani c')
})

test('follow-ups keep the voice language and the original reply until reset', () => {
  const turn = { ...emptyConversation(), partner: 'पानी चाहिए?', partnerLanguage: 'tamil' }
  const next = afterSpeech(turn, turn, 'हाँ')
  assert.equal(next.partnerLanguage, 'tamil')
  assert.deepEqual(next.alreadySaid, ['हाँ'])
  assert.equal(next.partner, '')
  assert.equal(emptyConversation().partnerLanguage, undefined)
})
