import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDwell } from '../src/lib/dwell.ts'

test('a short glance at a neighbor pauses the timer without changing keys', () => {
  const sample = createDwell()
  sample('H', 0, 900)
  sample('H', 200, 900)
  assert.equal(sample('I', 250, 900), null)
  assert.equal(sample('H', 300, 900).progress, 200 / 900)
  assert.equal(sample(null, 350, 900), null)
  assert.equal(sample('H', 400, 900).progress, 200 / 900)
  assert.equal(sample('I', 600, 900).progress, 0)
})

test('holding a key fires once and a new page needs a fresh dwell', () => {
  const sample = createDwell()
  const hits = []
  for (let time = 0; time <= 2400; time += 50) {
    if (sample('group', time, 900)?.fire) hits.push(time)
  }
  assert.deepEqual(hits, [900])
  assert.equal(sample('H', 2600, 900).progress, 0)
  assert.equal(sample('H', 3500, 900).progress, 0)
})

test('a page change cannot immediately select the next key', () => {
  const sample = createDwell()
  for (let time = 0; time <= 900; time += 100) sample('group', time, 900)
  assert.equal(sample('H', 1000, 900), null)
  const hits = []
  for (let time = 1300; time <= 2600; time += 50) {
    if (sample('H', time, 900)?.fire) hits.push(time)
  }
  assert.deepEqual(hits, [2400])
})
