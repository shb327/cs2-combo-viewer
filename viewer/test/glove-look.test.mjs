import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CLOTH_STEPS, GLOVE_RESOLVE, SHEEN_COLOR, SHEEN_ROUGHNESS_FLOOR, classicTextureSrgb, gloveMaterialParameters, keepBaseUnderSheen, sheenTint } from '../src/lib/materials/glove-look.ts'

// csgo_customglove's classic combos convert the pattern's colour from sRGB themselves (SrgbGammaToLinear on the
// pattern sample when g_nPatternMode is 2 or 3), so that texture must reach them as stored: an sRGB read on top
// converts it twice (Hydra Gloves | Case Hardened deep blue instead of pale, Marble Fade's pink and gold as red and
// orange). The shader's table marks g_tPattern as sRGB all the same.
test('a classic glove reads its pattern as stored when the pattern is the colour (modes 2 and 3)', () => {
  assert.equal(classicTextureSrgb('g_tPattern', true, 2), false) // Case Hardened, Fade, Marble Fade
  assert.equal(classicTextureSrgb('g_tPattern', true, 3), false)
})

test('the pattern as a palette mask (modes 0 and 1), and every other texture, follow the shader table', () => {
  assert.equal(classicTextureSrgb('g_tPattern', true, 0), true) // Crimson Kimono and the other print gloves
  assert.equal(classicTextureSrgb('g_tPattern', true, 1), true)
  assert.equal(classicTextureSrgb('g_tGrunge1', true, 2), true)
  assert.equal(classicTextureSrgb('g_tNormal', false, 2), false)
  assert.equal(classicTextureSrgb('g_tNoise', true, 2), true)
})

// The glove renders with csgo_character, whose cloth shading (g_bClothShading, feature F_CLOTH_SHADING) is a full
// replacement where the compositor's cloth mask is 1: no GGX and no multi-scatter compensation, a Charlie sheen whose
// colour is the specular F0, saturate(g_flSheenTintColor · √albedo · g_flSheenScale), its roughness the composited one,
// over an unreduced Lambert diffuse. The mask is the metalness map's z where it isn't metal: m.z · (1 − m.y).
// CLOTH_STEPS and SHEEN_COLOR are GLSL the resolve runs; they are plain enough to run here as they are.
const cv = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const helpers = { cv, clamp, sqrt: Math.sqrt, max: Math.max, min: Math.min }
/** The resolve's cloth statements for one texel: m is the metalness target's texel (pre-linearized, as the game writes it). */
function clothTexel(m, albedo, scale, tint = [1, 1, 1]) {
  const body = CLOTH_STEPS.map(([n, e]) => `const ${n} = ${e};`).join('\n')
  const scalars = new Function(...Object.keys(helpers), 'm', `${body}\nreturn { ${CLOTH_STEPS.map(([n]) => n).join(', ')} }`)(...Object.values(helpers), m)
  const channel = new Function(...Object.keys(helpers), 'albedo', 'tint', 'scale', 'cloth', `return ${SHEEN_COLOR};`)
  return { ...scalars, sheen: albedo.map((a, i) => channel(...Object.values(helpers), a, tint[i], scale, scalars.cloth)) }
}
const near = (actual, expected, eps = 1e-3) => actual.forEach((x, i) => assert.ok(Math.abs(x - expected[i]) < eps, `${actual} ≉ ${expected}`))
const pre = (x) => lin(x) // a value the game wrote pre-linearized into its sRGB target

test('cloth: the sheen colour is saturate(tint × √albedo × g_flSheenScale)', () => {
  // Sport Gloves | Occult (scale 4): √ of a deep red, times 4, clips to a pale pink-white.
  near(clothTexel({ y: pre(0), z: pre(1) }, [0.30, 0.02, 0.02], 4).sheen, [1, 0.5657, 0.5657])
  // Driver Gloves | Hand Sweaters (0.667): a soft, dim sheen.
  near(clothTexel({ y: pre(0), z: pre(1) }, [0.25, 0.25, 0.25], 0.667).sheen, [0.3335, 0.3335, 0.3335])
  // A tint scales it per channel.
  near(clothTexel({ y: pre(0), z: pre(1) }, [0.25, 0.25, 0.25], 1, [1, 0.5, 0]).sheen, [0.5, 0.25, 0])
})

test('cloth: no GGX where the glove is fabric, all of it elsewhere', () => {
  const cloth = clothTexel({ y: pre(0), z: pre(1) }, [0.3, 0.3, 0.3], 1)
  near([cloth.cloth], [1])
  // Specular intensity 0: three.js's F0 and F90 are both 0, so the GGX lobe and its multi-scatter compensation are gone.
  near([cloth.specular], [0])
  const leather = clothTexel({ y: pre(0), z: pre(0) }, [0.3, 0.3, 0.3], 1)
  near([leather.specular], [1])
  near(leather.sheen, [0, 0, 0])
  const half = clothTexel({ y: pre(0), z: pre(0.5) }, [0.25, 0.25, 0.25], 2)
  near([half.cloth, half.specular], [0.5, 0.5])
  near(half.sheen, [0.5, 0.5, 0.5])
})

test('cloth: metal is never cloth (the mask is m.z × (1 − m.y))', () => {
  const metal = clothTexel({ y: pre(1), z: pre(1) }, [0.8, 0.7, 0.4], 2)
  near([metal.cloth, metal.specular], [0, 1])
  near(metal.sheen, [0, 0, 0])
})

test('the sheen tint is the material\'s g_flSheenTintColor, from sRGB to linear; white when it has none', () => {
  near(sheenTint(undefined), [1, 1, 1])
  near(sheenTint([0.5, 0.5, 0.5]), [0.214, 0.214, 0.214])
  near(sheenTint([1, 0.5, 0, 0]), [1, 0.214, 0])
  near(sheenTint('nonsense'), [1, 1, 1])
})

test('the resolve runs the cloth statements and packs the maps three.js reads', () => {
  for (const [n, e] of CLOTH_STEPS) assert.ok(GLOVE_RESOLVE.includes(`float ${n} = ${e};`), `the resolve computes ${n}`)
  assert.ok(GLOVE_RESOLVE.includes(`vec3 sheen = ${SHEEN_COLOR};`))
  assert.match(GLOVE_RESOLVE, /uniform float uSheenScale;/)
  assert.match(GLOVE_RESOLVE, /uniform vec3 uSheenTint;/)
  // The cloth map: the sheen colour in rgb (three's sheenColorMap), the specular intensity in alpha (specularIntensityMap).
  assert.match(GLOVE_RESOLVE, /oCloth = vec4\(sheen, specular\);/)
  // The ORM map's alpha holds the composited roughness for the sheen (three's sheenRoughnessMap reads alpha), floored
  // where three's Charlie distribution is tabulated.
  assert.equal(SHEEN_ROUGHNESS_FLOOR, 0.07)
  assert.match(GLOVE_RESOLVE, /oOrm = vec4\(cv\(texture\(uAo, vUv\)\.x\), rough, metal, max\(rough, 0\.07\)\);/)
})

test('the material lights cloth with the per-texel sheen and its roughness', () => {
  const maps = { albedo: 'albedo', normal: 'normal', orm: 'orm', cloth: 'cloth' }
  const p = gloveMaterialParameters(maps)
  assert.equal(p.map, 'albedo')
  assert.equal(p.normalMap, 'normal')
  assert.equal(p.roughnessMap, 'orm')
  assert.equal(p.metalnessMap, 'orm')
  assert.equal(p.sheen, 1)
  assert.equal(p.sheenColor, 1) // the map holds the whole colour
  assert.equal(p.sheenColorMap, 'cloth')
  assert.equal(p.sheenRoughness, 1)
  assert.equal(p.sheenRoughnessMap, 'orm')
  assert.equal(p.specularIntensityMap, 'cloth')
})

test('the diffuse under the sheen is kept whole, as the game keeps its Lambert term', () => {
  const frag = THREE.ShaderLib.physical.fragmentShader
  assert.match(frag, /0\.157 \* max3\( material\.sheenColor \)/, 'three.js still darkens the base under its sheen')
  const patched = keepBaseUnderSheen(frag)
  assert.doesNotMatch(patched, /0\.157/)
  assert.match(patched, /outgoingLight = outgoingLight \* sheenEnergyComp \+ sheenSpecularDirect \+ sheenSpecularIndirect;/)
  assert.match(patched, /float sheenEnergyComp = 1\.0;/)
  assert.throws(() => keepBaseUnderSheen('void main() {}'), /sheen/)
})
