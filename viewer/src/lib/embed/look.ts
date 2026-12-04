import type { ComboError, ComboInput, ResolvedCombo } from './combo'

/**
 * `cs3d:setLook` (docs/embed.md, "Live look"): the float and seed of the combo shown, changed without loading it again.
 * Kept apart from combo.ts, with no imports but types, so the checks can be tested on their own.
 */

/** The fields a look may change: each item's float and seed. */
export const LOOK_KEYS = ['knife_float', 'knife_seed', 'gloves_float', 'gloves_seed'] as const
export type LookKey = (typeof LOOK_KEYS)[number]
/** A look as the page sends it: any of the four fields, numbers or strings as in `cs3d:load`. */
export type ComboLook = Partial<Record<LookKey, number | string>>

const bad = (message: string): ComboError => ({ code: 'bad-params', message })
const isLookKey = (key: string): key is LookKey => (LOOK_KEYS as readonly string[]).includes(key)

/**
 * The combo with the look applied (a field left out keeps its value), or what is wrong with the look itself. The
 * values' ranges are checked by `resolveCombo` on the result, as for a `cs3d:load`.
 */
export function mergeLook(input: ComboInput, look: unknown): ComboInput | ComboError {
  if (!look || typeof look !== 'object' || Array.isArray(look)) {
    return bad('look must be an object with knife_float, knife_seed, gloves_float or gloves_seed.')
  }
  const entries = Object.entries(look)
  if (!entries.length) return bad('look is empty: give knife_float, knife_seed, gloves_float or gloves_seed.')
  for (const [key, value] of entries) {
    if (!isLookKey(key)) {
      return bad(`look can't change ${key.slice(0, 40)}: only knife_float, knife_seed, gloves_float and gloves_seed.`)
    }
    const number = typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' && value.trim() !== ''
    if (!number) return bad(`${key} must be a number (got ${String(JSON.stringify(value)).slice(0, 40)}).`)
  }
  return { ...input, ...(look as ComboLook) }
}

/** A vanilla knife has no float or seed: a look may only change its gloves. */
export function checkLook(look: ComboLook, vanillaKnife: boolean): ComboError | null {
  if (vanillaKnife && ('knife_float' in look || 'knife_seed' in look)) return bad('A vanilla knife has no float or seed to change.')
  return null
}

/** Which items' float or seed differ between two looks of the same combo. */
export function lookChanges(a: ResolvedCombo, b: ResolvedCombo): { knife: boolean; gloves: boolean } {
  return {
    knife: a.knife.float !== b.knife.float || a.knife.seed !== b.knife.seed,
    gloves: a.gloves.float !== b.gloves.float || a.gloves.seed !== b.gloves.seed,
  }
}

/** The same knife and gloves, each with the same finish, on the same agent: only the look may differ. */
export const sameFinishes = (a: ResolvedCombo, b: ResolvedCombo): boolean =>
  a.knife.item === b.knife.item && a.knife.kit === b.knife.kit && a.gloves.item === b.gloves.item
  && a.gloves.kit === b.gloves.kit && a.agent === b.agent
