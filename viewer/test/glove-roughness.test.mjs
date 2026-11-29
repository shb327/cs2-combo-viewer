import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HEMI_OCT_STEPS, SURFACE_NORMAL_READ, gloveNormalInputs } from '../src/lib/materials/glove-look.ts'

// The newer gloves' surface and substrate normals (gloves/paints/volatile_02/textiles) are stored by the game with
// two roughness values in r and b and a hemi-octahedral normal in a and g: the compositor (combo 7) decodes the normal
// from .wy and writes .xz to its normal output's z and alpha, as the material's roughness. The export (VRF 20.1)
// decodes them like the other hemi-octahedral textures, from r and g: it writes an RGB normal of (r, g), moves b to
// alpha and drops a. So the PNG still holds r (through its RGB normal), g (likewise) and b (its alpha), not a.

/** VRF 20.1's Decode_HemiOct (TextureDecoders/Common.cs): a game texel (bytes) → the exported PNG's texel (bytes). */
function vrfExport([r, g, b]) {
  const nx = (r + g) / 255 - 1.003922, ny = (r - g) / 255, nz = 1 - Math.abs(nx) - Math.abs(ny)
  const l = Math.hypot(nx, ny, nz)
  const byte = (v) => Math.trunc(((v / l) * 0.5 + 0.5) * 255)
  return [byte(nx), byte(ny), byte(nz), b]
}

/** The viewer's reading of an exported texel (the statements its GLSL is built from): the compositor's r, g, b, a. */
const read = new Function('r', 'g', 'b', 'a', 'abs', 'max',
  HEMI_OCT_STEPS.map(([name, expr]) => `const ${name} = ${expr};`).join('\n') + `\nreturn [${SURFACE_NORMAL_READ.join(', ')}];`)
const viewerReads = (png) => read(...png.map((c) => c / 255), Math.abs, Math.max)

/** The game's decode of a and g (csgo_customglove: (a + g) - 1.00392162, a - g, 1 - |x| - |y|), normalized. */
function gameNormal(a, g) {
  const x = a + g - 1.00392162799835205078125, y = a - g, z = 1 - Math.abs(x) - Math.abs(y), l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}
const tiltDegrees = ([x, y, z]) => (Math.atan2(Math.hypot(x, y), z) * 180) / Math.PI

// Texels with the game's averages (texture_average.json) of textiles the newer gloves use, as bytes.
const TEXTILES = {
  brass: [61, 127, 61, 127], // glossy: roughness 0.24
  silk: [227, 128, 120, 128], // anisotropic: 0.89 and 0.47
  suede: [225, 128, 225, 115], // matte: 0.88
  ponte: [161, 128, 119, 129],
}

test('the compositor gets both roughness values the game stores (r and b), recovered from the export', () => {
  for (const [name, texel] of Object.entries(TEXTILES)) {
    const [r, , b] = viewerReads(vrfExport(texel))
    assert.ok(Math.abs(r - texel[0] / 255) <= 2 / 255, `${name}: r ${(r * 255).toFixed(1)}, game ${texel[0]}`)
    assert.ok(Math.abs(b - texel[2] / 255) < 1e-9, `${name}: b ${(b * 255).toFixed(1)}, game ${texel[2]}`)
  }
})

test('read as before (the RGB normal\'s x and z as roughness), brass came out rough and suede too glossy', () => {
  const brass = vrfExport(TEXTILES.brass), suede = vrfExport(TEXTILES.suede)
  assert.ok(brass[2] / 255 > 0.85, `brass b ${brass[2]}`) // the game's 0.24
  assert.ok(suede[2] / 255 < 0.75, `suede b ${suede[2]}`) // the game's 0.88
})

test('the normal keeps the game\'s g and no longer takes roughness for its lost half', () => {
  for (const [name, texel] of Object.entries(TEXTILES)) {
    const [, g, , a] = viewerReads(vrfExport(texel))
    assert.ok(Math.abs(g - texel[1] / 255) <= 2 / 255, `${name}: g ${(g * 255).toFixed(1)}, game ${texel[1]}`)
    // These textiles are flat on average: so is their normal as read, whatever their roughness.
    assert.ok(tiltDegrees(gameNormal(a, g)) < 1, `${name}: tilted ${tiltDegrees(gameNormal(a, g)).toFixed(1)}°`)
    // Before, a held the recovered r (roughness): suede's normal leaned about 66°.
    if (name === 'suede') assert.ok(tiltDegrees(gameNormal(texel[0] / 255, g)) > 60)
  }
})

test('the surface and substrate normals are read through it in the compositor\'s shader', () => {
  const out = gloveNormalInputs('void main() { vec4 n = textureGrad(g_tSurfaceNormal, vec3(uv, 0.0), dx, dy).xyzw; }')
  assert.ok(out.includes('n = normalWY(textureGrad(g_tSurfaceNormal, vec3(uv, 0.0), dx, dy)).xyzw;'))
  assert.match(out, new RegExp(`return vec4\\(${SURFACE_NORMAL_READ.map((e) => e.replace(/[.()]/g, '\\$&')).join(', ')}\\);`))
})
