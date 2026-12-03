/** The lowest pixel ratio the adaptive resolution goes down to. */
export const MIN_RATIO = 0.75

/**
 * The adaptive resolution: under ~30 fps (smoothed, over two seconds at least) it draws 20% fewer pixels a side,
 * down to 0.75×; over ~55 fps for a while it goes back up.
 */
export class AdaptiveResolution {
  /** The share of the screen's pixel ratio drawn (1 = full). */
  scale = 1
  /** A smoothed frame time (ms). */
  frameMs = 16
  private lastTick = 0
  private lastAdapt = 0

  /** The pixel ratio drawn on a screen of pixel ratio `auto` (at most 2). */
  ratio(auto: number): number {
    return Math.max(MIN_RATIO, auto * this.scale)
  }

  /** Back to full scale (the quality settings changed). */
  reset(): void {
    this.scale = 1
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
    if (!enabled || time - this.lastAdapt < 2000) return false
    if (this.frameMs > 34 && auto * this.scale > MIN_RATIO) {
      this.scale = Math.max(MIN_RATIO / auto, this.scale * 0.8)
    } else if (this.frameMs < 18 && this.scale < 1 && time - this.lastAdapt > 6000) {
      this.scale = Math.min(1, this.scale / 0.8)
    } else return false
    this.lastAdapt = time
    return true
  }
}
