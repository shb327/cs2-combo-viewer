import * as THREE from 'three'
import type { BonePose, InspectClip, ViewmodelPose } from './firstperson'

/**
 * A knife's first person as its viewmodel graph plays it (animation/graphs/viewmodel/viewmodel_knife*.vnmgraph): the
 * state machine `actions` with the states Idle, Inspect and Attack, and inside Idle the breathing loop (idle1) with
 * now and then an idle move (the state IdleBreaker: idle2).
 *
 * Times are in seconds on one clock.
 */

/**
 * How many breathing loops pass before an idle move: a whole number from the first to the second, at random, and the
 * move starts only where a loop ends. Chosen by eye, not from the game files: the graph starts a move when the game's
 * code sends it (`action_idle` with `action_reset`), and when it does so is in the code, not in the files.
 */
export const IDLE_MOVE_WAIT_LOOPS: readonly [number, number] = [3, 6]

/** The same for the first move after the knife appears: sooner, so it is seen without a long wait. Also chosen by eye. */
export const IDLE_MOVE_FIRST_WAIT_LOOPS: readonly [number, number] = [1, 2]

/** Breathing → move and move → breathing (Idle/SM's IdleBreaker transition and its State Completed one): 0.2 s, linear. */
export const IDLE_MOVE_BLEND = 0.2

/**
 * Into the inspect (actions' Global Transitions/Inspect): from fully in Idle (`WPN_STATE_IDLE` FullyInState), else
 * (from a swing, or while blending back into Idle). The shared graph's Float Switch picks 0.4 or 0.65; the Karambit's
 * 0.3 or 0.65; the Butterfly's and the Talon's own graphs have one value.
 */
const INSPECT_BLEND: Record<string, { idle: number; other: number }> = {
  default: { idle: 0.4, other: 0.65 },
  weapon_knife_karambit: { idle: 0.3, other: 0.65 },
  weapon_knife_butterfly: { idle: 0.2, other: 0.2 },
  weapon_knife_widowmaker: { idle: 0.3, other: 0.3 },
}
/** Back to Idle from the inspect (Transition Conduit: 0.3 s, InOutQuad) and from a swing (Global Transitions/Idle: 0.2 s, linear), in every knife graph. */
export const INSPECT_RETURN = 0.3
export const ATTACK_RETURN = 0.2
/**
 * R during an inspect: how long the inspect plays on before it goes back to Idle. Measured by eye, not
 * from the game files: no knife graph has a reload, Inspect only ends when the game's code sends `action_idle`.
 */
export const RELOAD_HOLD = 0.4
/**
 * F while the inspect plays on after R: the inspect starts again over the pose on screen (Inspect's own transition
 * ForceRestart, Restart on the Butterfly and the Talon: InOutQuad), `offset` seconds into its clip.
 */
const INSPECT_RESTART: Record<string, { blend: number; offset: number }> = {
  default: { blend: 0.3, offset: 0 },
  weapon_knife_karambit: { blend: 0.2, offset: 0.15 },
  weapon_knife_butterfly: { blend: 0.2, offset: 0.071 },
  weapon_knife_widowmaker: { blend: 0.2, offset: 0.1 },
}
/** Where an inspect can't be started again: its clip's WPN_BLOCK_INSPECT events, from and to in seconds. The other clips have none. */
const INSPECT_BLOCKED: Record<string, readonly (readonly [number, number])[]> = {
  lookat01_karambit: [[0, 0.567]],
  lookat01_butterfly: [[0.3, 0.667]],
  lookat02_butterfly: [[0, 1]],
  lookat03_butterfly: [[0, 0.4], [0.5, 0.833], [0.9, 1.167]],
  lookat01_talon: [[0.2, 0.567]],
  lookat02_talon: [[0, 0.333], [0.5, 0.733], [0.867, 1.033], [1.133, 1.3], [1.4, 1.6], [1.7, 1.9], [1.933, 2.1]],
  lookat01_stiletto: [[1.533, 2.033], [2.667, 3.167]],
  lookat02_css: [[1.533, 1.8], [1.933, 2.133], [2.567, 2.767]],
}
/** A swing cuts in at once (Global Transitions/Attack: 0 s). */
export const ATTACK_BLEND = 0

export const linear = (x: number): number => x
export const inOutQuad = (x: number): number => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

/** The inspect's blend-in for a knife (its item name), from fully in Idle or not. */
export function inspectBlend(item: string, fullyInIdle: boolean): number {
  const b = INSPECT_BLEND[item] ?? INSPECT_BLEND.default
  return fullyInIdle ? b.idle : b.other
}

/** The inspect started again after R, for a knife (its item name): the blend and where in the clip it starts. */
export function inspectRestart(item: string): { blend: number; offset: number } {
  return INSPECT_RESTART[item] ?? INSPECT_RESTART.default
}

/** Whether an inspect `time` seconds into its clip can't be started again. */
export function inspectBlocked(clip: string, time: number): boolean {
  return (INSPECT_BLOCKED[clip] ?? []).some(([from, to]) => time >= from && time < to)
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()

function blendBones(a: BonePose, b: BonePose, w: number): BonePose {
  const same = a.bones.length === b.bones.length && a.bones.every((n, i) => n === b.bones[i])
  const index = same ? null : new Map(a.bones.map((n, i) => [n, i]))
  return {
    ...b,
    pose: b.pose.map(([tb, rb, sb], i) => {
      const j = index ? index.get(b.bones[i]) : i
      if (j === undefined) return [tb, rb, sb]
      const [ta, ra, sa] = a.pose[j]
      qa.fromArray(ra)
      qb.fromArray(rb)
      return [[0, 1, 2].map((k) => ta[k] + (tb[k] - ta[k]) * w), qa.slerp(qb, w).toArray() as number[], sa + (sb - sa) * w]
    }),
  }
}

/** Where the left hand goes: a bone of the weapon's, which the hand IK reaches for (firstperson.ts, handIK). */
const LEFT_HAND_GOAL = 'wpnHand_L'
const boneMatrix = (p: BonePose, i: number): THREE.Matrix4 => {
  const [t, r, s] = p.pose[i]
  return new THREE.Matrix4().compose(new THREE.Vector3().fromArray(t), new THREE.Quaternion().fromArray(r), new THREE.Vector3(s, s, s))
}
/** A bone's place in the whole pose's space (null: no such bone). */
function placeOf(p: BonePose, bone: string): THREE.Vector3 | null {
  let i = p.bones.indexOf(bone)
  if (i < 0) return null
  const at = new THREE.Vector3().fromArray(p.pose[i][0])
  while ((i = p.parents[i]) >= 0) at.applyMatrix4(boneMatrix(p, i))
  return at
}

/**
 * In a blend, the left hand's goal goes straight from its place in `a` to its place in `b`. It hangs from the weapon, so
 * blended like the other bones it would swing round with a turning knife, taking the arm across the right hand. (The
 * right hand's goal has to turn with the knife: that hand holds it.)
 */
function straightenLeftHand(a: BonePose, b: BonePose, w: number, out: BonePose): void {
  const from = placeOf(a, LEFT_HAND_GOAL), to = placeOf(b, LEFT_HAND_GOAL)
  if (!from || !to) return
  const i = out.bones.indexOf(LEFT_HAND_GOAL), at = from.lerp(to, w), above: THREE.Matrix4[] = []
  for (let j = out.parents[i]; j >= 0; j = out.parents[j]) above.unshift(boneMatrix(out, j))
  for (const m of above) at.applyMatrix4(m.invert())
  out.pose[i] = [at.toArray(), out.pose[i][1], out.pose[i][2]]
}

/** The pose `w` of the way from `a` to `b` (0: a, 1: b): per bone, the translation lerped and the rotation slerped; the left hand's way is straight. */
export function blendPose(a: ViewmodelPose, b: ViewmodelPose, w: number): ViewmodelPose {
  if (w <= 0) return a
  if (w >= 1) return b
  const out: ViewmodelPose = { clip: b.clip, viewmodel: blendBones(a.viewmodel, b.viewmodel, w) }
  straightenLeftHand(a.viewmodel, b.viewmodel, w, out.viewmodel)
  if (a.weapon && b.weapon && a.weapon.skeleton === b.weapon.skeleton) out.weapon = { ...blendBones(a.weapon, b.weapon, w), skeleton: b.weapon.skeleton }
  else if (w < 0.5 ? a.weapon : b.weapon) out.weapon = w < 0.5 ? a.weapon : b.weapon
  return out
}

type Sample = (clip: InspectClip, time: number) => ViewmodelPose
const wrap = (t: number, d: number) => ((t % d) + d) % d

/**
 * The Idle state: the breathing loop and its moves. The breathing starts with the first pose asked for (the knife
 * appearing), so the first move's wait is whole loops from there.
 */
export class KnifeIdle {
  /** The moves to choose from (fetched after the knife is drawn; none: it only breathes). */
  moves: InspectClip[] = []
  /** Off: only the breathing (reduced motion). A move playing finishes. */
  movesOn = true
  /** Where the breathing's time 0 is (null until the first pose). */
  private origin: number | null = null
  /** The knife just appeared: no move, inspect or swing yet, so the next move has the short wait. */
  private first = true
  /** When the next move starts (a loop's end), or null while none is due yet. */
  private next: number | null = null
  private move: { clip: InspectClip; start: number } | null = null
  private readonly breath: InspectClip
  private readonly sample: Sample
  private readonly random: () => number

  constructor(breath: InspectClip, sample: Sample, random: () => number = Math.random) {
    this.breath = breath
    this.sample = sample
    this.random = random
  }

  /** The Idle state entered again at `t` (after an inspect or a swing): the breathing from its start, a new wait. */
  restart(t: number): void {
    this.origin = t
    this.first = false
    this.move = null
    this.next = null
  }

  /** Whether a move is playing at the last `pose`. */
  get moving(): boolean {
    return this.move !== null
  }

  /**
   * The next move's start: after a random number of loops (IDLE_MOVE_WAIT_LOOPS), counted from the loop playing at `t`.
   * The first move's (IDLE_MOVE_FIRST_WAIT_LOOPS) count from the knife appearing; if they have passed when the moves
   * arrive, it starts at the next loop's end.
   */
  private schedule(t: number): number {
    const d = this.breath.duration, origin = this.origin ?? t
    const [lo, hi] = this.first ? IDLE_MOVE_FIRST_WAIT_LOOPS : IDLE_MOVE_WAIT_LOOPS
    const loops = lo + Math.floor(this.random() * (hi - lo + 1))
    const done = Math.floor((t - origin) / d + 1e-6)
    return origin + (this.first ? Math.max(loops, done + 1) : done + loops) * d
  }

  /** A copy that goes on from here on its own: the loop or move playing now, and no new moves. */
  fork(): KnifeIdle {
    const copy = new KnifeIdle(this.breath, this.sample, this.random)
    copy.origin = this.origin
    copy.move = this.move
    return copy
  }

  private breathing(t: number): ViewmodelPose {
    return this.sample(this.breath, wrap(t - (this.origin ?? t), this.breath.duration))
  }

  /** The pose at `t` (not before the last one asked for). */
  pose(t: number): ViewmodelPose {
    const d = this.breath.duration
    this.origin ??= t
    if (this.move && t >= this.move.start + this.move.clip.duration) {
      // The move done: the breathing came back from its start IDLE_MOVE_BLEND before the move's end.
      this.origin = this.move.start + this.move.clip.duration - Math.min(IDLE_MOVE_BLEND, this.move.clip.duration)
      this.move = null
      this.next = null
    }
    if (!this.move) {
      if (!this.movesOn || !this.moves.length) this.next = null
      else {
        this.next ??= this.schedule(t)
        if (t >= this.next) {
          const start = this.next
          this.next = null
          this.first = false
          // Late by more than a frame or so (the page was hidden): wait again from here instead of a move half over.
          if (t - start < 0.25) this.move = { clip: this.moves[Math.floor(this.random() * this.moves.length)], start }
        }
      }
    }
    if (!this.move) return this.breathing(t)
    const { clip, start } = this.move
    const u = t - start, L = clip.duration, blend = Math.min(IDLE_MOVE_BLEND, L / 2)
    const m = this.sample(clip, u)
    if (u < blend) return blendPose(this.breathing(t), m, u / blend)
    if (u > L - blend) {
      const back = u - (L - blend)
      return blendPose(m, this.sample(this.breath, wrap(back, d)), back / blend)
    }
    return m
  }
}

/** An inspect the knife's graph chooses from, and its share of the choices (`inspect_variation`'s weights). */
export interface InspectChoice { clip: InspectClip; weight: number }

/** What feeds a pose at a time: a clip playing, the idle, or a blend of them. */
type Source = (t: number) => ViewmodelPose

/**
 * The knife's actions over its idle: an inspect or a swing takes over with the graph's blend, and when it ends the
 * Idle state comes back with the graph's blend (the breathing from its start).
 */
export class KnifeActions {
  readonly idle: KnifeIdle
  /** The inspects to choose from (fetched after the knife is drawn; none: the one `inspect` is given). */
  inspects: InspectChoice[] = []
  private action: { clip: InspectClip; kind: 'inspect' | 'attack'; start: number } | null = null
  private blend: { from: Source; start: number; duration: number; ease: (x: number) => number } | null = null
  /** When the inspect playing goes back to the idle after R, or null without an R. */
  private leave: number | null = null

  private readonly item: string
  private readonly sample: Sample
  private readonly random: () => number

  constructor(item: string, breath: InspectClip, sample: Sample, random: () => number = Math.random) {
    this.item = item
    this.sample = sample
    this.random = random
    this.idle = new KnifeIdle(breath, sample, random)
  }

  /** Whether an inspect or a swing is playing (at the last `pose`). */
  get playing(): 'inspect' | 'attack' | null {
    return this.action?.kind ?? null
  }

  /**
   * What plays now (an action, the idle or a blend in progress), going on by itself for a blend away from it: the idle
   * as a copy, so that starting the Idle state again doesn't jump in a blend still showing it.
   */
  private source(): Source {
    const action = this.action, blend = this.blend, idle = action ? null : this.idle.fork()
    const target: Source = action ? (t) => this.sample(action.clip, Math.min(t - action.start, action.clip.duration)) : (t) => idle!.pose(t)
    if (!blend) return target
    return (t) => {
      const p = (t - blend.start) / blend.duration
      return p >= 1 ? target(t) : blendPose(blend.from(t), target(t), blend.ease(Math.max(0, p)))
    }
  }

  /**
   * Starts an inspect or a swing at `t` (from its start, over whatever plays).
   * @param cut no blend in (what was on screen wasn't this knife's own animation)
   */
  play(clip: InspectClip, kind: 'inspect' | 'attack', t: number, cut = false): void {
    this.settle(t)
    this.leave = null
    const fullyInIdle = !this.action && !this.blend
    const duration = cut || kind === 'attack' ? ATTACK_BLEND : inspectBlend(this.item, fullyInIdle)
    this.blend = duration > 0 ? { from: this.source(), start: t, duration, ease: linear } : null
    this.action = { clip, kind, start: t }
  }

  /**
   * The inspect key (F) at `t`: one of the knife's inspects at random by their weights (`only` while there are none to
   * choose from). Ignored while an inspect plays, to its end, as in the game; but after R, while it still plays on, the
   * inspect stays: started again over the pose on screen, or going on where its clip doesn't allow that.
   * @param cut as in `play`
   * @returns whether an inspect started
   */
  inspect(only: InspectClip, t: number, cut = false): boolean {
    this.settle(t)
    const action = this.action
    if (action?.kind !== 'inspect') {
      this.play(this.choose(only), 'inspect', t, cut)
      return true
    }
    if (this.leave === null) return false
    this.leave = null
    if (inspectBlocked(action.clip.clip, t - action.start)) return false
    const { blend, offset } = inspectRestart(this.item)
    this.blend = { from: this.source(), start: t, duration: blend, ease: inOutQuad }
    this.action = { clip: this.choose(only), kind: 'inspect', start: t - offset }
    return true
  }

  private choose(only: InspectClip): InspectClip {
    let left = this.random() * this.inspects.reduce((sum, i) => sum + i.weight, 0)
    for (const { clip, weight } of this.inspects) {
      if (left < weight) return clip
      left -= weight
    }
    return only
  }

  /**
   * The reload key (R) at `t`: a knife has no reload, but the inspect playing ends: it plays on for RELOAD_HOLD, then
   * goes back to the idle with the inspect's usual blend. Pressed again meanwhile, it changes nothing. Nothing at any
   * other time.
   * @returns whether there was an inspect to end
   */
  cancelInspect(t: number): boolean {
    this.settle(t)
    if (this.playing !== 'inspect') return false
    this.leave ??= t + RELOAD_HOLD
    return true
  }

  /** The inspect R ended goes back to the idle once its time has come (unless its clip was over before that). */
  private settle(t: number): void {
    const action = this.action, leave = this.leave
    if (!action || leave === null || t < leave || leave >= action.start + action.clip.duration) return
    this.blend = { from: this.source(), start: leave, duration: INSPECT_RETURN, ease: inOutQuad }
    this.action = null
    this.leave = null
    this.idle.restart(leave)
  }

  /** Drops the inspect or swing playing and any blend; the idle goes on as it was. */
  stop(): void {
    this.action = null
    this.leave = null
    this.blend = null
  }

  /** The pose at `t` (not before the last one asked for). */
  pose(t: number): ViewmodelPose {
    this.settle(t)
    const action = this.action
    if (action && t >= action.start + action.clip.duration) {
      const end = action.start + action.clip.duration
      const last = this.sample(action.clip, action.clip.duration)
      this.action = null
      this.leave = null
      this.idle.restart(end)
      const inspect = action.kind === 'inspect'
      this.blend = { from: () => last, start: end, duration: inspect ? INSPECT_RETURN : ATTACK_RETURN, ease: inspect ? inOutQuad : linear }
    }
    const target = this.action ? this.sample(this.action.clip, t - this.action.start) : this.idle.pose(t)
    const blend = this.blend
    if (!blend) return target
    const p = (t - blend.start) / blend.duration
    if (p >= 1) { this.blend = null; return target }
    return blendPose(blend.from(t), target, blend.ease(Math.max(0, p)))
  }
}
