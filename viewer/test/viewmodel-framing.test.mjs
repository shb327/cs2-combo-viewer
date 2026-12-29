import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_VIEWMODEL, framingFor } from '../src/lib/viewer/viewer-options.ts'

const COMMON = { fov: 54, offsetX: 0.75, offsetY: -1, offsetZ: 2 }
const CLOSE = { fov: 68, offsetX: 2.5, offsetY: 0, offsetZ: 0 }
const BOWIE = { fov: 64, offsetX: -2, offsetY: 0, offsetZ: 0 }
const CLOSE_KNIVES = ['weapon_knife_push', 'weapon_knife_falchion']
const OTHER_KNIVES = [
  'weapon_bayonet', 'weapon_knife_butterfly', 'weapon_knife_canis', 'weapon_knife_cord', 'weapon_knife_css', 'weapon_knife_flip',
  'weapon_knife_gut', 'weapon_knife_gypsy_jackknife', 'weapon_knife_karambit', 'weapon_knife_kukri', 'weapon_knife_m9_bayonet',
  'weapon_knife_outdoor', 'weapon_knife_skeleton', 'weapon_knife_stiletto', 'weapon_knife_tactical', 'weapon_knife_ursus', 'weapon_knife_widowmaker',
]

test('the knives whose clips hold the hands closer have their own default framing', () => {
  for (const knife of CLOSE_KNIVES) assert.deepEqual(framingFor(DEFAULT_VIEWMODEL, knife), CLOSE, knife)
  assert.deepEqual(framingFor(DEFAULT_VIEWMODEL, 'weapon_knife_survival_bowie'), BOWIE)
})

test('every other knife, a gun and no weapon keep the common default', () => {
  for (const weapon of [...OTHER_KNIVES, 'weapon_ak47', undefined]) assert.deepEqual(framingFor(DEFAULT_VIEWMODEL, weapon), COMMON, weapon)
})

test('a framing somebody chose holds for every knife, whichever setting it changes', () => {
  for (const change of [{ fov: 60 }, { offsetX: 1 }, { offsetY: 0 }, { offsetZ: -1.5 }]) {
    for (const knife of [...CLOSE_KNIVES, 'weapon_knife_survival_bowie', 'weapon_knife_karambit']) assert.deepEqual(framingFor({ ...DEFAULT_VIEWMODEL, ...change }, knife), { ...COMMON, ...change }, knife)
  }
})

test('the hand, the sway and the gloves are not part of the framing', () => {
  const vm = { ...DEFAULT_VIEWMODEL, leftHanded: true, sway: false, gloveFloat: 0.5, gloveSeed: 7 }
  assert.deepEqual(framingFor(vm, 'weapon_knife_push'), CLOSE)
})
