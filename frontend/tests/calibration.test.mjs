import test from 'node:test'
import assert from 'node:assert/strict'
import { calibrationSampler, center } from '../src/lib/calibration.ts'
import { homeKeys, letterKeys } from '../src/lib/keyboard.ts'
import { showPrediction } from '../src/lib/prediction.ts'

test('both layouts fit the WebGazer training window', () => {
  assert.deepEqual(homeKeys.slice(-3), ['Space', 'Delete', 'More'])
  assert.deepEqual(letterKeys, ['F', 'G', 'H', 'I', 'J', 'Back'])
  let count = 0
  for (const key of [...homeKeys, ...letterKeys]) {
    const sample = calibrationSampler(0)
    const capture = () => {
      count++
      return true
    }
    assert.equal(sample(900, capture), undefined)
    assert.equal(sample(950, capture), 'sampling')
    assert.equal(sample(970, capture), undefined)
    assert.equal(sample(1110, capture), 'sampling')
    assert.equal(sample(1270, capture), 'complete', key)
    assert.equal(sample(1600, capture), undefined)
  }
  assert.equal(count, 45)
})

test('missing eye features do not advance calibration', () => {
  const sample = calibrationSampler(100)
  assert.equal(
    sample(1050, () => false),
    'missing',
  )
  assert.equal(
    sample(1200, () => true),
    undefined,
  )
  assert.equal(
    sample(1500, () => true),
    'sampling',
  )
  assert.equal(
    sample(1700, () => true),
    'sampling',
  )
  assert.equal(
    sample(1900, () => true),
    'complete',
  )
})

test('the cursor uses viewport coordinates and hides on lost or invalid predictions', () => {
  globalThis.window = { innerWidth: 800, innerHeight: 600 }
  const dot = { style: {} }
  const point = center({ left: 210, top: 130, width: 205, height: 100 })
  assert.equal(showPrediction(dot, point), point)
  assert.equal(dot.style.transform, 'translate3d(312.5px, 180px, 0)')
  assert.equal(dot.hidden, false)
  for (const invalid of [null, { x: NaN, y: 5 }, { x: -1, y: 5 }, { x: 500, y: 600 }]) {
    assert.equal(showPrediction(dot, invalid), null)
    assert.equal(dot.hidden, true)
  }
  delete globalThis.window
})
