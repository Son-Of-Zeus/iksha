import test from 'node:test'
import assert from 'node:assert/strict'
import { calibrationSampler, center, assessCalibration, createTracker } from '../src/lib/calibration.ts'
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

function observations(dx, dy) {
  return Array.from({ length: 9 }, (_, i) => {
    const bounds = { left: (i % 3) * 220, top: Math.floor(i / 3) * 140, width: 200, height: 120 }
    const { x, y } = center(bounds)
    const samples = [-1, 0, 0, 1, 800].map((noise) => ({ x: x + dx + noise, y: y + dy + noise }))
    return { bounds, samples }
  })
}

test('corrects repeatable drift while ignoring outliers', () => {
  assert.deepEqual(assessCalibration(observations(20, -70)), { hits: 9, offset: { x: -20, y: 70 } })
  assert.deepEqual(assessCalibration(observations(5, 2)), { hits: 9, offset: { x: 0, y: 0 } })
})

test('a constant prediction cannot pass for different keys', () => {
  const checks = observations(0, 0)
  for (const check of checks) check.samples = checks[4].samples
  assert.ok(assessCalibration(checks).hits <= 1)
})

test('a single bad frame does not jump keys and tracking loss clears old positions', () => {
  const track = createTracker({ x: 10, y: -10 })
  const a = { x: 100, y: 100 }
  const b = { x: 500, y: 600 }
  track(a, 0)
  track(a, 50)
  assert.deepEqual(track(b, 100), { x: 110, y: 90 })
  assert.equal(track(null, 150), null)
  assert.deepEqual(track(b, 200), { x: 510, y: 590 })
  assert.deepEqual(track(a, 700), { x: 110, y: 90 })
})
