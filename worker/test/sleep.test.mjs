// A Mac that sleeps during a job: noticed, the claim released as `slept`, and kept from idle sleep meanwhile.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { after, before, beforeEach, test } from 'node:test'
import { createApi, NetworkError } from '../src/api.mjs'
import { keepAwake } from '../src/keepawake.mjs'
import { SLEEP_GAP_MS, watchSleep } from '../src/sleepwatch.mjs'
import { createWorker, FatalError, RenderError } from '../src/worker.mjs'
import { startFakeApi } from './fake-api.mjs'
import { drawnFrame, memoryLog } from './helpers.mjs'

const RELEASE = '3de0d6e58111'
const config = { renderTimeoutMs: 120_000, pollIntervalMs: 5_000, renderRevision: 1 }
const MINUTE = 60_000

/** A clock moved by hand: `run` passes awake time, with its ticks; `sleep` jumps, as a sleeping machine's does. */
function fakeClock() {
  let t = Date.UTC(2026, 0, 1)
  const ticks = new Set()
  return {
    now: () => t,
    every: (fn, ms) => { const tick = { fn, ms }; ticks.add(tick); return () => ticks.delete(tick) },
    run(ms) { for (let left = ms; left > 0; left -= 1_000) { t += Math.min(left, 1_000); for (const { fn } of ticks) fn() } },
    sleep(ms) { t += ms },
    get ticking() { return ticks.size },
  }
}

let clock, apiLag, fake, token
before(async () => { fake = await startFakeApi({ now: () => clock.now() - apiLag }); token = fake.addWorker('mac') })
beforeEach(() => { clock = fakeClock(); apiLag = 0; fake.clear() })
after(() => fake.close())

const addCombo = () => fake.addCombo({
  glove: { def_index: 5034, paint_index: 10033, float: 0.15, seed: 269 },
  knife: { def_index: 507, paint_index: 415, float: 0.01, seed: 1 },
  agent: { def_index: 5404 },
})
const drawn = () => ({ png: drawnFrame(), release: RELEASE })
const timeout = () => { throw new RenderError('timeout', 'no answer from the viewer in 120 s') }

/** A worker whose renders are `behave(n, opts)`, with its keep-awake's starts and stops in `awake`. */
function setup(behave, { api = createApi({ apiUrl: fake.url, token: () => token }) } = {}) {
  const { log, lines } = memoryLog()
  const awake = []
  let n = 0
  const worker = createWorker({
    api, log, config, now: clock.now, every: clock.every, sleptPauseMs: 1,
    renderer: { render: async (combo, opts) => { awake.push('render'); return behave(++n, opts) } },
    keepAwake: () => { awake.push('start'); return () => awake.push('stop') },
  })
  return { worker, lines, awake }
}
const answers = () => fake.events.filter((e) => e.type !== 'claimed').map((e) => [e.type, e.reason])

test('a sleep during a render: released as slept, not counted, and drawn again', async () => {
  const id = addCombo()
  const { worker, lines } = setup((n) => { if (n > 1) return drawn(); clock.sleep(2 * MINUTE); timeout() })
  const stats = await worker.run({ once: true })
  assert.deepEqual(stats, { stored: 1, failed: 0, dropped: 0, released: 1 })
  assert.deepEqual(answers(), [['released', 'slept'], ['stored', undefined]])
  assert.equal(fake.combo(id).attempts, 0)
  assert.ok(lines.some((l) => /^info the Mac slept: released claim/.test(l) && /"reason":"slept"/.test(l) && /asleep for 120 s/.test(l)))
})

test('a sleep longer than the lease: its counted attempt is taken back', async () => {
  const id = addCombo()
  const { worker } = setup((n) => { if (n > 1) return drawn(); clock.sleep(16 * MINUTE); timeout() })
  await worker.run({ once: true })
  assert.deepEqual(answers(), [['lease_expired', undefined], ['released', 'slept'], ['stored', undefined]])
  assert.equal(fake.combo(id).attempts, 0)
})

test('a render that ends well after a sleep: stored if the lease lasts, else released as slept', async () => {
  addCombo()
  const { worker } = setup((n) => { clock.sleep(n === 1 ? 16 * MINUTE : MINUTE); return drawn() })
  const stats = await worker.run({ once: true })
  assert.deepEqual(stats, { stored: 1, failed: 0, dropped: 0, released: 1 })
  assert.deepEqual(answers(), [['lease_expired', undefined], ['released', 'slept'], ['stored', undefined]])
})

test('the upload cut off by a sleep: released as slept', async () => {
  addCombo()
  const real = createApi({ apiUrl: fake.url, token: () => token })
  let uploads = 0
  const api = { ...real, upload: async (...args) => { if (++uploads > 1) return real.upload(...args); clock.sleep(16 * MINUTE); throw new NetworkError('PUT: ECONNRESET') } }
  const stats = await setup(drawn, { api }).worker.run({ once: true })
  assert.deepEqual(stats, { stored: 1, failed: 0, dropped: 0, released: 1 })
})

test('a new claim whose lease is already spent (the API\'s clock is behind after a wake): released, not drawn', async () => {
  const id = addCombo()
  apiLag = 17 * MINUTE
  const real = createApi({ apiUrl: fake.url, token: () => token })
  // The API's clock catches up after the release.
  const api = { ...real, release: async (...args) => { await real.release(...args); apiLag = 0 } }
  const { worker, lines, awake } = setup(drawn, { api })
  const stats = await worker.run({ once: true })
  assert.deepEqual(stats, { stored: 1, failed: 0, dropped: 0, released: 1 })
  assert.deepEqual(awake, ['start', 'stop', 'start', 'render', 'stop'])
  assert.equal(fake.combo(id).attempts, 0)
  assert.ok(lines.some((l) => /the Mac slept/.test(l) && /the API's clock is behind/.test(l)))
})

test('a real timeout still reports timeout and counts', async () => {
  const id = addCombo()
  const { worker } = setup(() => { clock.run(120_000); timeout() })
  const stats = await worker.run({ once: true })
  assert.deepEqual(stats, { stored: 0, failed: 1, dropped: 0, released: 0 })
  assert.deepEqual(answers(), [['failed', 'timeout']])
  assert.equal(fake.combo(id).attempts, 1)
})

test('a sleep before the job is not the job\'s: a crash still counts', async () => {
  addCombo()
  clock.sleep(60 * MINUTE)
  const { worker } = setup(() => { clock.run(5_000); throw new RenderError('render_failed', 'the page crashed') })
  await worker.run({ once: true })
  assert.deepEqual(answers(), [['failed', 'render_failed']])
})

test('a PNG the API refuses still counts, also after a sleep', async () => {
  addCombo()
  const api = createApi({ apiUrl: fake.url, token: () => token, fetch: (url, init) => fetch(url, init.method === 'PUT' ? { ...init, headers: { ...init.headers, 'Content-Type': 'image/jpeg' } } : init) })
  await setup(() => { clock.sleep(MINUTE); return drawn() }, { api }).worker.run({ once: true })
  assert.deepEqual(answers(), [['failed', 'render_failed']])
})

test('the release as slept is tried again while the network is down', async () => {
  const id = addCombo()
  const real = createApi({ apiUrl: fake.url, token: () => token })
  let releases = 0
  const api = { ...real, release: async (...args) => { if (++releases === 1) throw new NetworkError('POST: ECONNREFUSED'); return real.release(...args) } }
  await setup((n) => { if (n > 1) return drawn(); clock.sleep(2 * MINUTE); timeout() }, { api }).worker.run({ once: true })
  assert.equal(releases, 2)
  assert.deepEqual(answers(), [['released', 'slept'], ['stored', undefined]])
  assert.equal(fake.combo(id).attempts, 0)
})

test('kept awake for each job only, and let go after a failure too', async () => {
  addCombo(); addCombo()
  const { worker, awake } = setup((n) => { if (n === 1) throw new RenderError('asset_missing', 'unknown-knife'); return drawn() })
  await worker.run({ once: true })
  assert.deepEqual(awake, ['start', 'render', 'stop', 'start', 'render', 'stop'])
  assert.equal(clock.ticking, 0)
})

test('let go when the worker stops during a job, and on an unexpected error', async () => {
  addCombo()
  const stopped = setup((n, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new RenderError('render_failed', 'stopping')))
    stopped.worker.stop()
  }))
  await stopped.worker.run()
  assert.deepEqual(stopped.awake, ['start', 'render', 'stop'])
  assert.deepEqual(answers(), [['released', 'shutting_down']])

  const broken = setup(() => { throw new Error('a bug') })
  await assert.rejects(broken.worker.run(), /a bug/)
  assert.deepEqual(broken.awake, ['start', 'render', 'stop'])

  fake.clear()
  addCombo()
  const noGpu = setup(() => { throw new RenderError('render_failed', 'no WebGL2', { fatal: true, release: 'gpu_unavailable' }) })
  await assert.rejects(noGpu.worker.run(), (e) => e instanceof FatalError && e.exitCode === 4)
  assert.deepEqual(noGpu.awake, ['start', 'render', 'stop'])
  assert.equal(clock.ticking, 0)
})

test('nothing due: the Mac is not kept awake', async () => {
  const { worker, awake } = setup(drawn)
  await worker.run({ once: true })
  assert.deepEqual(awake, [])
})

test('the watch: awake time and short gaps are no sleep, a long gap is, before any tick follows it', () => {
  const watch = watchSleep(clock)
  clock.run(10 * MINUTE)
  clock.sleep(SLEEP_GAP_MS)
  assert.equal(watch.sleptMs(), 0)
  clock.sleep(MINUTE)
  assert.equal(watch.sleptMs(), MINUTE)
  clock.run(MINUTE)
  assert.equal(watch.sleptMs(), MINUTE)
  watch.stop()
  assert.equal(clock.ticking, 0)
})

test('caffeinate: against idle sleep, tied to the worker, without its environment; stopped by its stop', () => {
  const { log, lines } = memoryLog()
  const child = Object.assign(new EventEmitter(), { unref() {}, killed: 0, kill() { this.killed++ } })
  const calls = []
  const stop = keepAwake({ log, platform: 'darwin', pid: 4242, spawn: (...args) => { calls.push(args); return child } })
  assert.deepEqual(calls, [['/usr/bin/caffeinate', ['-i', '-t', '300', '-w', '4242'], { stdio: 'ignore', env: {} }]])
  assert.equal(child.killed, 0)
  stop()
  assert.equal(child.killed, 1)
  child.emit('error', new Error('spawn ENOENT'))
  assert.ok(lines.some((l) => /^warn caffeinate did not start/.test(l)))
  keepAwake({ log, platform: 'darwin', spawn: () => { throw new Error('EAGAIN') } })()
  keepAwake({ log, platform: 'linux', spawn: () => assert.fail('not on Linux') })()
})
