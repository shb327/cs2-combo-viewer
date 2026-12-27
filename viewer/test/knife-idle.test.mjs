import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDLE_MOVE_FIRST_WAIT_LOOPS, IDLE_MOVE_WAIT_LOOPS, KnifeActions, KnifeIdle, RELOAD_HOLD, blendPose, inOutQuad, inspectBlend, inspectBlocked, inspectRestart } from '../src/lib/viewer/knife-idle.ts'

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

test('the waits: 1 or 2 loops for the first move, 3 to 6 after', () => {
  assert.deepEqual(IDLE_MOVE_FIRST_WAIT_LOOPS, [1, 2])
  assert.deepEqual(IDLE_MOVE_WAIT_LOOPS, [3, 6])
})

/** The first move's start in `frames` is `start`, within a frame or so. */
function startsAt(frames, start, what) {
  const first = frames.find(([, p]) => x(p) > 0)
  assert.ok(first, `${what}: a move played`)
  assert.ok(first[0] >= start - 1e-6 && first[0] < start + 1 / 30, `${what}: started at ${first[0]}, not ${start}`)
}

test('the first move starts 1 or 2 loops after the knife appears, whatever the clock says then', () => {
  for (const from of [0, 0.5, 101.3]) for (const [r, loops] of [[0, 1], [0.49, 1], [0.5, 2], [0.999, 2]]) {
    const idle = new KnifeIdle(BREATH, sample, always(r))
    idle.moves = [MOVE]
    close(y(idle.pose(from)), 0, 'the breathing from its start')
    startsAt(run(idle, from, from + 20), from + loops * 2, `from ${from}, random ${r}`)
  }
})

test('moves arriving late: within the first wait it holds, after it the first move starts at the next loop\'s end', () => {
  for (const [arrive, r, start] of [[1.5, 0, 2], [1.5, 0.999, 4], [2.5, 0.999, 4], [2.5, 0, 4], [9.3, 0, 10], [9.3, 0.999, 10]]) {
    const idle = new KnifeIdle(BREATH, sample, always(r))
    for (const [, p] of run(idle, 0, arrive)) close(x(p), 0, 'breathing only')
    idle.moves = [MOVE]
    startsAt(run(idle, arrive, arrive + 20), start, `arrived at ${arrive}, random ${r}`)
  }
})

test('after an inspect or a swing the wait is 3 to 6 loops from its end, also before any move played', () => {
  for (const [action, kind] of [[INSPECT, 'inspect'], [SWING, 'attack']]) for (const [r, loops] of [[0, 3], [0.5, 5], [0.999, 6]]) {
    const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(r))
    a.idle.moves = [MOVE]
    a.pose(0)
    a.play(action, kind, 1)
    const end = 1 + action.duration
    run(a, 1, end + 0.5)
    startsAt(run(a, end + 0.5, end + 20), end + loops * 2, `${kind}, random ${r}`)
  }
})

test('the move blends in and out over 0.2 s, linearly, and the breathing comes back from its start', () => {
  const idle = new KnifeIdle(BREATH, sample, always(0))
  idle.moves = [MOVE]
  idle.pose(0)
  close(x(idle.pose(2)), 0, 'the move starts at 2 s')
  close(x(idle.pose(2.05)), 2.5, 'a quarter in')
  close(x(idle.pose(2.1)), 5, 'half in')
  close(x(idle.pose(2.5)), 10, 'the move alone')
  close(x(idle.pose(2.9)), 5, 'half back')
  const after = idle.pose(3.1)
  close(x(after), 0, 'breathing again')
  close(y(after), 0.3, 'the breathing restarted 0.2 s before the move ended')
})

test('the next move waits 3 to 6 loops from the breathing coming back', () => {
  for (const [r, first, loops] of [[0, 2, 3], [0.5, 4, 5], [0.999, 4, 6]]) {
    const idle = new KnifeIdle(BREATH, sample, always(r))
    idle.moves = [MOVE]
    // The first move is 1 s long; the breathing is back from 0.2 s before its end.
    const back = first + 0.8
    run(idle, 0, first + 1.1)
    const second = back + loops * 2
    startsAt(run(idle, first + 1.1, second + 1.1), second, `second move, random ${r}`)
    startsAt(run(idle, second + 1.1, second + 20), second + 0.8 + loops * 2, `third move, random ${r}`)
  }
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
  close(x(idle.pose(2.6)), 0, 'no move from the middle')
  startsAt(run(idle, 2.6, 20), 8, 'the wait again, 3 loops from the one playing')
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
  run(a, 0, 2.45)
  close(x(a.pose(2.5)), 10, 'in the move')
  a.play(INSPECT, 'inspect', 2.5)
  close(x(a.pose(2.6)), 10 + 90 * 0.25, 'a quarter of the way from the move')
  close(x(a.pose(2.9)), 100, 'the inspect alone')
  close(x(a.pose(6.5 + 0.075)), 100 * (1 - inOutQuad(0.25)), 'back to the idle: a quarter of 0.3 s')
  close(x(a.pose(6.5 + 0.15)), 50, 'halfway back')
  const back = a.pose(6.9)
  close(x(back), 0, 'breathing')
  close(y(back), 0.4, 'the breathing from its start at the inspect\'s end')
  assert.equal(a.playing, null)
})

test('a swing cuts in at once and returns over 0.2 s linearly; an inspect then blends over 0.65 s', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.idle.moves = [MOVE]
  run(a, 0, 2.45)
  close(x(a.pose(2.5)), 10, 'in the move')
  a.play(SWING, 'attack', 2.5)
  close(x(a.pose(2.5)), 50, 'the swing at once over the move')
  close(x(a.pose(3.6)), 25, 'halfway back to the idle')
  a.play(INSPECT, 'inspect', 3.6)
  // The blend's source goes on: by 3.7 s the return to the idle it started from is done (0).
  close(x(a.pose(3.6 + 0.1625)), 100 * 0.25, 'a quarter of 0.65 s')
  close(x(a.pose(3.6 + 0.325)), 100 * 0.5, 'half of 0.65 s')
  a.play(SWING, 'attack', 4)
  close(x(a.pose(4)), 50, 'a swing cuts the inspect')
})

test('Butterfly: inspect over 0.2 s even from a swing', () => {
  const a = new KnifeActions('weapon_knife_butterfly', BREATH, sample, always(0))
  a.pose(0)
  a.play(SWING, 'attack', 1)
  a.play(INSPECT, 'inspect', 1.5)
  close(x(a.pose(1.6)), 75, 'half of 0.2 s')
  close(x(a.pose(1.7)), 100, 'the inspect alone')
})

const INSPECT2 = clip('lookat02', 200, 3)
const INSPECT3 = clip('lookat03', 300, 5)

test('F during an inspect does nothing, however late or often; after its end it starts one again', () => {
  const a = new KnifeActions('weapon_knife_karambit', BREATH, sample, always(0))
  a.pose(0)
  assert.equal(a.inspect(INSPECT, 1), true)
  for (const t of [1.1, 1.2, 1.3, 2, 3.5, 4.9]) {
    a.pose(t)
    assert.equal(a.inspect(INSPECT, t), false, `ignored at ${t}`)
    if (t > 1.3) { close(x(a.pose(t)), 100, 'the inspect alone'); close(y(a.pose(t)), t - 1, 'going on from its start') }
  }
  a.pose(5.1)
  assert.equal(a.playing, null, 'over')
  assert.equal(a.inspect(INSPECT, 5.1), true, 'taken while blending back to the idle')
})

test('F during a swing starts the inspect; a swing cuts an inspect', () => {
  const a = new KnifeActions('weapon_knife_karambit', BREATH, sample, always(0))
  a.pose(0)
  a.play(SWING, 'attack', 1)
  assert.equal(a.inspect(INSPECT, 1.5), true)
  a.play(SWING, 'attack', 3)
  assert.equal(a.playing, 'attack')
  close(x(a.pose(3)), 50, 'the swing at once')
})

test('R: the inspect plays on for 0.4 s, then back over 0.3 s InOutQuad; at other times it does nothing', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.pose(0.5)
  assert.equal(a.cancelInspect(0.5), false, 'in the idle')
  close(y(a.pose(1)), 0.5, 'the breathing goes on')
  a.play(SWING, 'attack', 1)
  assert.equal(a.cancelInspect(1.2), false, 'in a swing')
  assert.equal(a.playing, 'attack')
  a.pose(3)
  a.inspect(INSPECT, 3)
  a.pose(4.5)
  assert.equal(RELOAD_HOLD, 0.4)
  assert.equal(a.cancelInspect(4.5), true)
  assert.equal(a.cancelInspect(4.7), true, 'R again doesn\'t hold it longer')
  close(x(a.pose(4.89)), 100, 'still the inspect alone')
  close(y(a.pose(4.89)), 1.89, 'playing on')
  close(x(a.pose(4.9 + 0.075)), 100 * (1 - inOutQuad(0.25)), 'a quarter of 0.3 s')
  assert.equal(a.playing, null)
  assert.equal(a.cancelInspect(5), false, 'already going back')
  const back = a.pose(5.3)
  close(x(back), 0, 'the idle')
  close(y(back), 0.4, 'the breathing from its start as the inspect ends')
})

test('R just before the inspect\'s end: it ends as it would have', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.pose(0)
  a.inspect(INSPECT, 0)
  a.pose(3.8)
  a.cancelInspect(3.8)
  close(x(a.pose(4.15)), 50, 'halfway back from its own end')
  close(y(a.pose(4.5)), 0.5, 'the breathing from the clip\'s end')
  a.inspect(INSPECT, 5)
  close(x(a.pose(6.5)), 100, 'that R doesn\'t end the next inspect')
})

test('R then F: within the 0.4 s the inspect starts again over the pose on screen, by the knife\'s graph', () => {
  for (const [item, blend, offset] of [['weapon_knife_m9_bayonet', 0.3, 0], ['weapon_knife_karambit', 0.2, 0.15], ['weapon_knife_butterfly', 0.2, 0.071], ['weapon_knife_widowmaker', 0.2, 0.1]]) {
    assert.deepEqual(inspectRestart(item), { blend, offset })
    const a = new KnifeActions(item, BREATH, sample, always(0))
    a.inspects = [{ clip: INSPECT, weight: 1 }]
    a.pose(0)
    a.inspect(INSPECT, 0)
    a.pose(1)
    a.cancelInspect(1)
    a.pose(1.2)
    a.inspects = [{ clip: INSPECT2, weight: 1 }]
    assert.equal(a.inspect(INSPECT, 1.2), true)
    close(x(a.pose(1.2)), 100, `${item}: no jump`)
    close(x(a.pose(1.2 + blend / 4)), 100 + 100 * inOutQuad(0.25), `${item}: from the first inspect, never the idle`)
    close(x(a.pose(1.2 + blend)), 200, `${item}: the new inspect alone, chosen again`)
    close(y(a.pose(1.2 + blend)), offset + blend, `${item}: from its place in the clip`)
    close(x(a.pose(2.5)), 200, `${item}: R's return is dropped`)
    assert.equal(a.inspect(INSPECT, 2.5), false, `${item}: F without R is ignored again`)
  }
})

test('R then F later: a new inspect from its start, over 0.65 s within the return and 0.4 s once back in the idle', () => {
  for (const [wait, blend] of [[0.5, 0.65], [0.8, 0.4]]) {
    const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
    a.pose(0)
    a.inspect(INSPECT, 0)
    a.pose(1)
    a.cancelInspect(1)
    const f = 1 + wait
    a.pose(f)
    assert.equal(a.inspect(INSPECT, f), true)
    assert.ok(x(a.pose(f + blend - 0.01)) < 100, `still blending just before ${blend} s`)
    close(x(a.pose(f + blend)), 100, `the inspect alone after ${blend} s`)
    close(y(a.pose(f + blend)), blend, 'from its start')
  }
})

test('R then F where the clip doesn\'t allow a restart: the inspect goes on, and R is forgotten', () => {
  const karambit = clip('lookat01_karambit', 100, 4)
  const a = new KnifeActions('weapon_knife_karambit', BREATH, sample, always(0))
  a.pose(0)
  a.inspect(karambit, 0)
  a.pose(0.3)
  a.cancelInspect(0.3)
  a.pose(0.5)
  assert.equal(a.inspect(karambit, 0.5), false, 'blocked to 0.567 s')
  close(y(a.pose(1.5)), 1.5, 'going on')
  a.cancelInspect(1.5)
  assert.equal(a.inspect(karambit, 1.6), true, 'allowed after it')
  close(y(a.pose(2)), 0.55, 'from 0.15 s')
  assert.deepEqual([0.29, 0.3, 0.66, 0.667].map((t) => inspectBlocked('lookat01_butterfly', t)), [false, true, true, false])
  assert.equal(inspectBlocked('lookat01_bayonet', 0), false)
})

test('a swing after R cuts the inspect, and R doesn\'t end the swing', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.pose(0)
  a.inspect(INSPECT, 0)
  a.pose(1)
  a.cancelInspect(1)
  a.play(SWING, 'attack', 1.2)
  close(x(a.pose(1.9)), 50, 'the swing alone past R\'s 0.4 s')
  assert.equal(a.playing, 'attack')
})

test('R and F mashed: the knife stays up near the inspect\'s start, never back to the idle', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  a.pose(0)
  for (let i = 0; i < 40; i++) {
    const t = i * 0.12
    const p = a.pose(t)
    if (t > 0.6) { close(x(p), 100, `the inspect at ${t}`); assert.ok(y(p) < 0.6, `near its start at ${t}`) }
    if (i % 2) a.cancelInspect(t); else a.inspect(INSPECT, t)
  }
})

test('R and F pressed quickly over and over never jump', () => {
  const a = new KnifeActions('weapon_knife_m9_bayonet', BREATH, sample, always(0))
  let last = a.pose(1.3), n = 0
  for (let t = 1.3; t < 8; t += 1 / 60) {
    const p = a.pose(t)
    assert.ok(Math.abs(x(p) - x(last)) < 12, `x at ${t}: ${x(last)} to ${x(p)}`)
    assert.ok(Math.abs(y(p) - y(last)) < 0.25, `time at ${t}: ${y(last)} to ${y(p)}`)
    last = p
    if (++n % 6 === 0) { if (n % 12) a.inspect(INSPECT, t); else a.cancelInspect(t) }
  }
})

test('each inspect is one of the knife\'s, at random by their weights; without a list always the one it has', () => {
  const pick = (r, inspects) => {
    const a = new KnifeActions('weapon_knife_butterfly', BREATH, sample, always(r))
    a.inspects = inspects
    a.pose(0)
    a.inspect(INSPECT, 0)
    return x(a.pose(1))
  }
  const three = [{ clip: INSPECT, weight: 2 }, { clip: INSPECT2, weight: 1 }, { clip: INSPECT3, weight: 1 }]
  assert.deepEqual([0, 0.49, 0.5, 0.74, 0.75, 0.999].map((r) => pick(r, three)), [100, 100, 200, 200, 300, 300])
  const equal = [{ clip: INSPECT, weight: 1 }, { clip: INSPECT2, weight: 1 }]
  assert.deepEqual([0, 0.49, 0.5, 0.999].map((r) => pick(r, equal)), [100, 100, 200, 200])
  assert.deepEqual([0, 0.999].map((r) => pick(r, [])), [100, 100])
})

test('in a blend the left hand goes straight to its place, however the knife it hangs from turns', () => {
  const half = Math.SQRT1_2
  // The knife at (10, 0, 0) and (20, 0, 0), turned 0 and 180 degrees about z; the hand's goal in the knife's space.
  const pose = (wpn, turn, goal) => ({ clip: '', viewmodel: { bones: ['root_motion', 'wpn', 'wpnHand_L', 'wpnHand_R'], parents: [-1, 0, 1, 1], pose: [[[0, 0, 0], [0, 0, 0, 1], 1], [wpn, turn, 1], [goal, [0, 0, 0, 1], 1], [[1, 0, 0], [0, 0, 0, 1], 1]] } })
  const a = pose([10, 0, 0], [0, 0, 0, 1], [0, 5, -8]), b = pose([20, 0, 0], [0, 0, 1, 0], [0, -5, 0])
  // In the whole pose's space: from (10, 5, -8) to (20, 5, 0). Halfway the knife is at (15, 0, 0), turned 90 degrees.
  const mid = blendPose(a, b, 0.5).viewmodel.pose
  close(mid[1][1][2], half, 'the knife turned halfway')
  const [gx, gy, gz] = mid[2][0]
  close(15 - gy, 15, 'x: halfway')
  close(gx, 5, 'y: straight on, not round with the knife')
  close(gz, -4, 'z: halfway')
  assert.deepEqual(mid[3][0], [1, 0, 0], 'the right hand stays on the knife')
  assert.equal(blendPose(a, b, 0), a)
  assert.equal(blendPose(a, b, 1), b)
  assert.deepEqual(a.viewmodel.pose[2][0], [0, 5, -8], 'the poses blended are left as they were')
})
