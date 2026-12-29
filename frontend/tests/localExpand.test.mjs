import test from 'node:test'
import assert from 'node:assert/strict'
import { grammarFor, matchesKeys, parseLocalKeys, promptFor } from '../src/lib/localExpandCore.ts'

test('initials and spelled hints stay in order', () => {
  assert.deepEqual(parseLocalKeys('h a i f'), ['h', 'a', 'i', 'f'])
  assert.deepEqual(parseLocalKeys('m paani c'), ['m', 'paani', 'c'])
  assert.match(grammarFor(['h', 'a', 'i', 'f']), /\[hH\] tail " " \[aA\] tail/)
  assert.match(grammarFor(['m', 'paani', 'c']), /\[pP\] \[aA\] \[aA\] \[nN\] \[iI\] punct/)
})

test('local replies must follow the keys', () => {
  assert.equal(matchesKeys('How about Italian food?', ['h', 'a', 'i', 'f']), true)
  assert.equal(matchesKeys('How about Indian food.', ['h', 'a', 'i', 'f']), true)
  assert.equal(matchesKeys('I want water', ['h', 'a', 'i', 'f']), false)
  assert.equal(matchesKeys('Meet paani carefully', ['m', 'paani', 'c']), true)
  assert.equal(matchesKeys('Please call paani now', ['m', 'paani', 'c']), false)
})

test('prompt stays English and includes context', () => {
  const prompt = promptFor({
    partner: 'What kind of food are you interested in?',
    alreadySaid: [],
    keys: ['h', 'a', 'i', 'f'],
    vocabulary: ['Amma'],
  })
  assert.match(prompt, /Partner: What kind of food are you interested in\?/)
  assert.match(prompt, /Vocabulary: Amma/)
  assert.match(prompt, /Keys: h a i f/)
  assert.match(prompt, /Word count: 4/)
})
