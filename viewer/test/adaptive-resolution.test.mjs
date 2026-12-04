import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AdaptiveResolution, MIN_RATIO } from '../src/lib/viewer/adaptive-resolution.ts'

const VSYNC = 1000 / 60

/** A small seeded random source, so every run sees the same frames. */
function random(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

/**
 * Runs the adaptive resolution against a simulated device for `seconds`.
 * @param o.screen the screen's pixel ratio (at most 2 counts)
 * @param o.work the frame's cost (ms) at pixel ratio `ratio` (null: free)
 * @param o.cap the animation frame interval the browser allows (ms; a 30 fps cap is two vsyncs), or a function of time
 * @param o.miss the share of frames that miss a vsync and come one tick late
 * @param o.stalls spans of time ({ from, to } ms) whose frames take `ms`, on every `every`-th frame
 * @returns the pixel ratio drawn over time ({ t, ratio } each frame) and the last ratio
 */
function run({ screen = 2, work = () => 4, cap = VSYNC, miss = 0.05, seconds = 60, enabled = true, stalls = [], every = 1 }) {
  const auto = Math.min(screen, 2)
  const a = new AdaptiveResolution()
  const rand = random(7)
  const history = []
  let t = 1000
  while (t < 1000 + seconds * 1000) {
    const ratio = a.ratio(auto)
    const limit = typeof cap === 'function' ? cap(t) : cap
    const tick = limit > VSYNC + 1 ? limit : VSYNC
    // A frame takes as many ticks as its work needs (at least one), and now and then one more.
    let dt = Math.max(1, Math.ceil(work(ratio, t) / tick - 1e-9)) * tick
    if (rand() < miss) dt += VSYNC
    const stall = stalls.find((s) => t >= s.from && t < s.to)
    if (stall && history.length % every === 0) dt = stall.ms
    t += dt
    a.frame(t, auto, enabled)
    history.push({ t, ratio: a.ratio(auto) })
  }
  return { history, last: a.ratio(auto) }
}

/** The share of the time after `from` (ms) spent at pixel ratio `ratio`. */
function shareAt(history, ratio, from) {
  let at = 0, all = 0
  for (let i = 1; i < history.length; i++) {
    if (history[i].t < from) continue
    const dt = history[i].t - history[i - 1].t
    all += dt
    if (Math.abs(history[i - 1].ratio - ratio) < 1e-6) at += dt
  }
  return at / all
}

/** A GPU whose frame cost grows with the pixels drawn: `full` ms at pixel ratio 2. */
const fillBound = (full, fixed = 2) => (ratio) => fixed + (full - fixed) * (ratio / 2) ** 2

test('a fast GPU at 60 fps keeps the full scale', () => {
  const { history } = run({ work: fillBound(8) })
  assert.equal(shareAt(history, 2, 0), 1)
})

test('a frame-rate cap of 30 fps (a cross-origin frame not yet clicked, Low Power Mode) keeps the full scale', () => {
  const { history, last } = run({ work: fillBound(8), cap: 2 * VSYNC })
  assert.equal(last, 2)
  // (it may try a lower scale once, briefly)
  assert.ok(shareAt(history, 2, 0) > 0.9, `at 2× ${(shareAt(history, 2, 0) * 100).toFixed(0)}% of the time`)
  assert.equal(shareAt(history, 2, 20_000), 1)
})

test('a 30 fps cap with load stalls at the start comes back to the full scale', () => {
  const stalls = [{ from: 1000, to: 4000, ms: 120 }, { from: 6000, to: 7000, ms: 70 }]
  const { history, last } = run({ work: fillBound(8), cap: 2 * VSYNC, miss: 0.1, stalls })
  assert.equal(last, 2)
  assert.equal(shareAt(history, 2, 40_000), 1)
})

test('when the cap lifts (a click in the frame) the full scale stays', () => {
  const { history, last } = run({ work: fillBound(8), cap: (t) => (t < 20_000 ? 2 * VSYNC : VSYNC) })
  assert.equal(last, 2)
  assert.equal(shareAt(history, 2, 30_000), 1)
})

test('stalls while a combo loads don\'t make a lower scale look like it helped', () => {
  // The page holds every frame to ~50 ms whatever the scale; the first 2 s of loading add stalls of 150 ms.
  const stalls = [{ from: 1000, to: 3000, ms: 150 }]
  const { history } = run({ work: () => 40, cap: VSYNC, miss: 0, stalls, every: 3 })
  assert.equal(shareAt(history, 2, 6_000), 1)
})

test('a phone whose GPU can\'t keep up at full scale draws fewer pixels', () => {
  const { history, last } = run({ screen: 3, work: fillBound(60) })
  assert.ok(last < 1.5, `ends at ${last}×`)
  assert.ok(shareAt(history, 2, 20_000) < 0.1)
})

test('a very slow GPU goes down to about the lowest scale', () => {
  // (the last step to 0.75× is undone if its frames take as many vsyncs as at 0.82×)
  const { history, last } = run({ work: fillBound(200, 10) })
  assert.ok(last >= MIN_RATIO && last < 0.85, `ends at ${last}×`)
  assert.ok(shareAt(history, MIN_RATIO, 30_000) + shareAt(history, 2 * 0.8 ** 4, 30_000) > 0.85)
})

test('a slow GPU behind a 30 fps cap draws fewer pixels, but no fewer than the cap needs', () => {
  // 45 ms at 2×: 1.6× fits in the cap's 33 ms, lower would only blur it.
  const { history, last } = run({ work: fillBound(45), cap: 2 * VSYNC })
  assert.ok(last < 2, `ends at ${last}×`)
  assert.ok(last > 1.25, `ends at ${last}×`)
  assert.ok(shareAt(history, 2, 20_000) < 0.15)
})

test('a GPU that needs a lower scale gets it back when it speeds up', () => {
  // (heavy for 20 s, a background task, say, then light)
  const { last } = run({ work: (ratio, t) => (t < 20_000 ? fillBound(60) : fillBound(8))(ratio) })
  assert.equal(last, 2)
})

test('turned off (fixed resolutions, the screenshot mode) it never changes the scale', () => {
  for (const work of [fillBound(8), fillBound(60), fillBound(200, 10)]) {
    for (const cap of [VSYNC, 2 * VSYNC]) {
      const { history } = run({ work, cap, enabled: false })
      assert.equal(shareAt(history, 2, 0), 1)
    }
  }
})
