// Notices that the machine slept during a job. Node's monotonic clock goes on counting while a Mac sleeps, so it can't
// be compared with the wall clock; instead a tick every second notes the time, and a long gap between two ticks is time
// the process didn't run.
const TICK_MS = 1_000
/** A gap longer than this is a sleep; a shorter one may be a busy machine. */
export const SLEEP_GAP_MS = 20_000

const interval = (fn, ms) => {
  const t = setInterval(fn, ms)
  t.unref()
  return () => clearInterval(t)
}

/**
 * @param {{ now?: () => number, every?: (fn: () => void, ms: number) => () => void }} [opts] a clock and a timer, for tests
 */
export function watchSleep({ now = Date.now, every = interval } = {}) {
  let last = now()
  let slept = 0
  function tick() {
    const t = now()
    if (t - last > SLEEP_GAP_MS) slept += t - last
    last = t
  }
  const stop = every(tick, TICK_MS)
  return {
    /** Milliseconds slept since the watch began, 0 for none; also counts a sleep that no tick has followed yet. */
    sleptMs() { tick(); return slept },
    stop,
  }
}
