import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDLE_MOVE_WAIT_LOOPS, KnifeActions, KnifeIdle, inOutQuad, inspectBlend } from '../src/lib/viewer/knife-idle.ts'

/**
 * Stand-in clips: one bone whose x is the clip's `value` and whose y is the time sampled, so a pose shows which clips
 * it blends and in what share (x), and where in the clip it is (y, unblended).
 */
const clip = (name, value, duration) => ({ clip: name, value, duration, frames: 2 })
const sample = (c, time) => ({ clip: c.clip, viewmodel: { bones: ['b'], parents: [-1], pose: [[[c.value, time, 0], [0, 0, 0, 1], 1]] } })
const x = (pose) => pose.viewmodel.pose[0][0][0]
const y = (pose) => pose.viewmodel.pose[0][0][1]
const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`)

const BREATH = clip('idle1', 0, 2)
const MOVE = clip('idle2', 10, 1)
const INSPECT = clip('lookat01', 100, 4)
const SWING = clip('light_miss1', 50, 1)
/** A random source that always gives `v`. */
const always = (v) => () => v

/** The idle sampled every 1/60 s from `from` to `to`: [t, pose]. */
function run(idle, from, to) {
  const out = []
  for (let t = from; t <= to; t += 1 / 60) out.push([t, idle.pose(t)])
  return out
}

test('without moves the idle is the plain loop it was', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  for (const [t, p] of run(idle, 0, 30)) { close(x(p), 0, 'breathing only'); close(y(p), t % 2, `loop time at ${t}`) }
})

test('a move starts after 3 to 6 loops, only where a loop ends', () => {
  for (const [r, loops] of [[0, IDLE_MOVE_WAIT_LOOPS[0]], [0.999, IDLE_MOVE_WAIT_LOOPS[1]], [0.5, 5]]) {
    const idle = new KnifeIdle(BREATH, sample, always(r))
    idle.moves = [MOVE]
    const frames = run(idle, 0.5, 20)
    const first = frames.find(([, p]) => x(p) > 0)
    assert.ok(first, 'a move played')
    const start = loops * 2
    assert.ok(first[0] >= start && first[0] < start + 1 / 30, `random ${r}: started at ${first[0]}, a loop's end is ${start}`)
  }
})

test('the move blends in and out over 0.2 s, linearly, and the breathing comes back from its start', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  idle.moves = [MOVE]
  idle.pose(0)
  close(x(idle.pose(6)), 0, 'the move starts at 6 s')
  close(x(idle.pose(6.05)), 2.5, 'a quarter in')
  close(x(idle.pose(6.1)), 5, 'half in')
  close(x(idle.pose(6.5)), 10, 'the move alone')
  close(x(idle.pose(6.9)), 5, 'half back')
  const after = idle.pose(7.1)
  close(x(after), 0, 'breathing again')
  close(y(after), 0.3, 'the breathing restarted 0.2 s before the move ended')
})

test('the next move waits 3 to 6 loops from the breathing coming back', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  idle.moves = [MOVE]
  const frames = run(idle, 0, 20).filter(([, p]) => x(p) === 10)
  const starts = frames.filter(([t], i) => i === 0 || t - frames[i - 1][0] > 0.5).map(([t]) => t)
  // First move 6–7 s; the breathing back from 6.8 s; three loops: the next one at 12.8 s (and a third at 19.6 s).
  assert.equal(starts.length, 3)
  assert.ok(Math.abs(starts[1] - 12.8 - 0.2) < 1 / 30, `second move alone from ${starts[1]}`)
})

test('reduced motion: no moves', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  idle.moves = [MOVE]
  idle.movesOn = false
  for (const [, p] of run(idle, 0, 30)) close(x(p), 0, 'breathing only')
})

test('a page hidden past a move\'s start doesn\'t jump into it half over', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  idle.moves = [MOVE]
  idle.pose(0)
  close(x(idle.pose(6.6)), 0, 'no move from the middle')
})

test('inspect blend-in: the graph\'s values per knife', () => {
  assert.equal(inspectBlend('weapon_knife_m9_bayonet', true), 0.4)
  assert.equal(inspectBlend('weapon_knife_m9_bayonet', false), 0.65)
  assert.equal(inspectBlend('weapon_knife_karambit', true), 0.3)
  assert.equal(inspectBlend('weapon_knife_karambit', false), 0.65)
  assert.equal(inspectBlend('weapon_knife_butterfly', true), 0.2)
  assert.equal(inspectBlend('weapon_knife_butterfly', false), 0.2)
  assert.equal(inspectBlend('weapon_knife_widowmaker', true), 0.3)
  assert.equal(inspectBlend('weapon_knife_widowmaker', false), 0.3)
})

test('an inspect during a move blends in over 0.4 s from the move, then back over 0.3 s InOutQuad', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.idle.moves = [MOVE]
  run(a, 0, 6.45)
  close(x(a.pose(6.5)), 10, 'in the move')
  a.play(INSPECT, 'inspect', 6.5)
  close(x(a.pose(6.6)), 10 + 90 * 0.25, 'a quarter of the way from the move')
  close(x(a.pose(6.9)), 100, 'the inspect alone')
  close(x(a.pose(10.5 + 0.075)), 100 * (1 - inOutQuad(0.25)), 'back to the idle: a quarter of 0.3 s')
  close(x(a.pose(10.5 + 0.15)), 50, 'halfway back')
  const back = a.pose(10.9)
  close(x(back), 0, 'breathing')
  close(y(back), 0.4, 'the breathing from its start at the inspect\'s end')
  assert.equal(a.playing, null)
})

test('a swing cuts in at once and returns over 0.2 s linearly; an inspect then blends over 0.65 s', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.idle.moves = [MOVE]
  run(a, 0, 6.45)
  close(x(a.pose(6.5)), 10, 'in the move')
  a.play(SWING, 'attack', 6.5)
  close(x(a.pose(6.5)), 50, 'the swing at once over the move')
  close(x(a.pose(7.6)), 25, 'halfway back to the idle')
  a.play(INSPECT, 'inspect', 7.6)
  // The blend's source goes on: by 7.7 s the return to the idle it started from is done (0).
  close(x(a.pose(7.6 + 0.1625)), 100 * 0.25, 'a quarter of 0.65 s')
  close(x(a.pose(7.6 + 0.325)), 100 * 0.5, 'half of 0.65 s')
  a.play(SWING, 'attack', 8)
  close(x(a.pose(8)), 50, 'a swing cuts the inspect')
})

test('Butterfly: inspect over 0.2 s even from a swing', () => {
  const a = new KnifeActions('weapon_knife_butterfly', BREATH, sample, always(0))
  a.pose(0)
  a.play(SWING, 'attack', 1)
  a.play(INSPECT, 'inspect', 1.5)
  close(x(a.pose(1.6)), 75, 'half of 0.2 s')
  close(x(a.pose(1.7)), 100, 'the inspect alone')
})
