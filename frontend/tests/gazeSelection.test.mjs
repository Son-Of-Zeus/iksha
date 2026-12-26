import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGazeSelection } from '../src/lib/gazeSelection.ts'

function replay(t, mode, interval, missEvery = 0) {
  const clicks = []
  const completions = []
  const cursor = { style: {} }
  const offset = { x: 10, y: 5 }
  const sample = createGazeSelection(cursor, offset, 900, mode)
  const key = { dataset: { gazeId: 'key-FGHIJ' }, click: () => clicks.push(key.dataset.gazeId) }
  globalThis.window = { innerWidth: 800, innerHeight: 600 }
  globalThis.document = {
    elementFromPoint(x, y) {
      assert.deepEqual([x, y], [400, 150])
      return { closest: () => key }
    },
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  for (let i = 0; i < 30; i++) {
    const missed = missEvery > 0 && (i + 1) % missEvery === 0
    const result = sample(missed ? null : { x: 390, y: 145 }, i * interval)
    assert.equal(cursor.hidden, missed)
    if (result?.fire) completions.push(i * interval)
  }
  return { clicks, completions }
}

test('one missing reading in five pauses progress in both preview and typing', (t) => {
  const preview = replay(t, 'preview', 160, 5)
  const keyboard = replay(t, 'typing', 160, 5)
  assert.deepEqual(preview.completions, [1280])
  assert.deepEqual(keyboard.completions, preview.completions)
  assert.deepEqual(preview.clicks, [])
  assert.deepEqual(keyboard.clicks, ['key-FGHIJ'])
})

test('slow frames can select once without counting a long camera stall', (t) => {
  assert.deepEqual(replay(t, 'typing', 350).clicks, ['key-FGHIJ'])
  assert.deepEqual(replay(t, 'typing', 800).clicks, [])
})
