import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LOOK_KEYS, checkLook, lookChanges, mergeLook, sameFinishes } from '../src/lib/embed/look.ts'

const source = (path) => readFileSync(new URL(`../src/lib/${path}`, import.meta.url), 'utf8')

const INPUT = { knife: 507, knife_paint: 44, knife_float: 0.5, gloves: 5030, gloves_paint: 10038, gloves_float: '0.06', agent: 4613 }

test('a look changes only the fields it gives', () => {
  assert.deepEqual(mergeLook(INPUT, { knife_float: 0.153 }), { ...INPUT, knife_float: 0.153 })
  assert.deepEqual(mergeLook(INPUT, { gloves_seed: '12', knife_seed: 0 }), { ...INPUT, gloves_seed: '12', knife_seed: 0 })
  assert.deepEqual(mergeLook(INPUT, { knife_float: 0.2, knife_seed: 7, gloves_float: 0.3, gloves_seed: 1000 }),
    { ...INPUT, knife_float: 0.2, knife_seed: 7, gloves_float: 0.3, gloves_seed: 1000 })
  assert.deepEqual(LOOK_KEYS, ['knife_float', 'knife_seed', 'gloves_float', 'gloves_seed'])
})

test('a seed of 0 is a value, not a field left out', () => {
  assert.equal(mergeLook({ ...INPUT, gloves_seed: 55 }, { gloves_seed: 0 }).gloves_seed, 0)
})

test('a missing, empty or malformed look is bad-params', () => {
  for (const look of [undefined, null, 'knife_float=0.2', 3, [], {}]) {
    assert.equal(mergeLook(INPUT, look).code, 'bad-params', JSON.stringify(look))
  }
})

test('a look may not change the items, the agent or anything else', () => {
  for (const key of ['knife', 'knife_paint', 'gloves', 'gloves_paint', 'agent', 'map', 'view', '__proto__x']) {
    const result = mergeLook(INPUT, { knife_float: 0.2, [key]: 1 })
    assert.equal(result.code, 'bad-params', key)
    assert.match(result.message, /only knife_float, knife_seed, gloves_float and gloves_seed/)
  }
})

test('a value that is not a number or a numeric string is bad-params', () => {
  for (const value of [null, '', '  ', true, {}, [0.2], Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(mergeLook(INPUT, { knife_float: value }).code, 'bad-params', String(value))
  }
})

test('a vanilla knife has no float or seed to change', () => {
  assert.equal(checkLook({ knife_float: 0.1 }, true)?.code, 'bad-params')
  assert.equal(checkLook({ knife_seed: 3 }, true)?.code, 'bad-params')
  assert.equal(checkLook({ gloves_seed: 3 }, true), null)
  assert.equal(checkLook({ knife_seed: 3 }, false), null)
})

const resolved = (knife, gloves, agent = 'customplayer_a') => ({
  knife: { item: 'weapon_knife_karambit', kit: 'aa_flames', float: 0.5, seed: 0, ...knife },
  gloves: { item: 'sporty_gloves', kit: 'sporty_hedge_maze', float: 0.06, seed: 0, ...gloves },
  agent,
  combo: {},
})

test('what a look changes, item by item', () => {
  const a = resolved({}, {})
  assert.deepEqual(lookChanges(a, resolved({ float: 0.6 }, {})), { knife: true, gloves: false })
  assert.deepEqual(lookChanges(a, resolved({}, { seed: 9 })), { knife: false, gloves: true })
  assert.deepEqual(lookChanges(a, resolved({ seed: 1 }, { float: 0.7 })), { knife: true, gloves: true })
  assert.deepEqual(lookChanges(a, resolved({}, {})), { knife: false, gloves: false })
})

test('the same finishes and agent, whatever the look', () => {
  const a = resolved({}, {})
  assert.ok(sameFinishes(a, resolved({ float: 0.9, seed: 4 }, { float: 0.7, seed: 2 })))
  assert.ok(!sameFinishes(a, resolved({ kit: 'aa_fade' }, {})))
  assert.ok(!sameFinishes(a, resolved({}, { item: 'slick_gloves' })))
  assert.ok(!sameFinishes(a, resolved({}, {}, 'customplayer_b')))
})

test('cs3d:ready lists look, and the protocol stays version 2', () => {
  const combo = source('embed/combo.ts')
  assert.match(combo, /export const COMBO_VERSION = 2\b/)
  assert.match(combo, /export const COMBO_FEATURES = \[[^\]]*'look'[^\]]*\] as const/)
})

test('cs3d:setLook is a command the embed reads', () => {
  assert.match(source('embed/combo-protocol.ts'), /const COMMANDS = new Set\(\[[^\]]*'cs3d:setLook'/)
})
