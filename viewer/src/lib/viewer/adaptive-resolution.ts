/** The lowest pixel ratio the adaptive resolution goes down to. */
export const MIN_RATIO = 0.75

/** A smoothed frame time over this (ms, under ~29 fps) is slow. */
const SLOW_MS = 34
/** Under this (ms, over ~55 fps) the device has room to spare. */
const FAST_MS = 18
/** Each step draws this share of the pixels a side. */
const STEP = 0.8
/** How long each judgement's window of frames is (ms): a change is judged on the window after it, against the one before. */
const WINDOW = 2000
/** How long it stays at a lower scale before trying a higher one again (ms). */
const RETRY = 6000
/** A lower scale helped when it cut the (median) frame time by at least this share. */
const HELPED = 0.1
/** A higher scale hurt when it made frames slow and longer by more than this share. */
const HURT = 0.1
/** Slowness found not to come from the pixels is ignored until frames get this much slower than it. */
const CAP_SLACK = 1.2

/** A scale change waiting to be judged: which way, from what scale, when, and the frame time before it. */
interface Trial { down: boolean; from: number; at: number; ms: number }

/**
 * The adaptive resolution: draws fewer pixels while frames are slow, and keeps a lower scale only while it helps.
 *
 * Frames can be slow because the GPU can't fill the pixels, or because the browser hands out animation frames at a
 * capped rate whatever the page draws (Safari: 30 fps in a frame from another site until the visitor clicks in it, and
 * in Low Power Mode). The frame time alone can't tell the two apart: a GPU that misses every other vsync also runs at
 * exactly 30 fps. So each change is a trial, judged on the median frame time of the two seconds after it:
 * - Under ~29 fps it draws 20% fewer pixels a side (down to 0.75×). If the frames didn't get faster, the pixels weren't
 *   the cause: it goes back, and ignores that frame time from then on (until frames get clearly slower).
 * - At a lower scale, every 6 s it tries 20% more. It keeps that unless frames got slow and slower (a GPU that really
 *   can't keep up: then it stays lower and tries that scale again only once it runs over ~55 fps).
 */
export class AdaptiveResolution {
  /** The share of the screen's pixel ratio drawn (1 = full). */
  scale = 1
  /** A smoothed frame time (ms), for showing the frame rate. */
  frameMs = 16
  private lastTick = 0
  /** The window of frames being measured: when it started, and its frame times. */
  private windowStart = 0
  private window: number[] = []
  private lastChange = 0
  private trial: Trial | null = null
  /** A frame time found not to come from the pixels (a frame-rate cap); null: none found. */
  private capMs: number | null = null
  /** A scale found too much for the GPU: not tried again until frames are fast. */
  private ceiling: number | null = null

  /** The pixel ratio drawn on a screen of pixel ratio `auto` (at most 2). */
  ratio(auto: number): number {
    return Math.max(MIN_RATIO, auto * this.scale)
  }

  /** Back to full scale, with nothing learnt (the quality settings changed). */
  reset(): void {
    this.scale = 1
    this.trial = null
    this.windowStart = this.lastTick
    this.window = []
    this.capMs = null
    this.ceiling = null
  }

  /**
   * One frame drawn at `time` (ms, the animation frame's time). With `enabled`, may change the scale.
   * @returns whether the scale changed
   */
  frame(time: number, auto: number, enabled: boolean): boolean {
    const dt = this.lastTick ? time - this.lastTick : 16
    this.lastTick = time
    // (a hidden tab or a long load stall isn't a slow frame)
    if (dt > 250) return false
    this.frameMs += (dt - this.frameMs) * 0.05
    if (!enabled) {
      this.trial = null
      return false
    }
    this.window.push(dt)
    if (time - this.windowStart < WINDOW) return false
    // The median frame time over the last two seconds (all of them at the scale drawn now): a few stalls while
    // something loads don't count, a GPU that is slow on every frame does.
    const ms = median(this.window)
    this.windowStart = time
    this.window = []
    if (ms < FAST_MS) this.ceiling = null

    const trial = this.trial
    if (trial) {
      this.trial = null
      if (trial.down) {
        if (ms <= trial.ms * (1 - HELPED)) return false
        // Fewer pixels didn't help: not the GPU. Back up, and don't take this frame time for slowness again.
        this.capMs = Math.max(trial.ms, ms)
        return this.change(trial.from, time, null)
      }
      if (ms > SLOW_MS && ms > trial.ms * (1 + HURT)) {
        this.ceiling = this.scale
        return this.change(trial.from, time, null)
      }
      // More pixels and no slower: whatever slowness there is isn't the pixels.
      if (ms > SLOW_MS) this.capMs = Math.max(this.capMs ?? 0, ms)
      return false
    }

    const capped = this.capMs !== null && ms <= this.capMs * CAP_SLACK
    if (ms > SLOW_MS && !capped && auto * this.scale > MIN_RATIO + 1e-9) {
      return this.change(Math.max(MIN_RATIO / auto, this.scale * STEP), time, { down: true, from: this.scale, at: time, ms })
    }
    const up = Math.min(1, this.scale / STEP)
    if (this.scale < 1 && time - this.lastChange >= RETRY && (this.ceiling === null || up < this.ceiling - 1e-9)) {
      return this.change(up, time, { down: false, from: this.scale, at: time, ms })
    }
    return false
  }

  private change(scale: number, time: number, trial: Trial | null): boolean {
    this.scale = scale
    this.lastChange = time
    this.trial = trial
    return true
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
