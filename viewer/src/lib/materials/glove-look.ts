/**
 * How the glove compositor's outputs become the glove's look: which textures it reads as sRGB, how its output modes
 * are resolved into maps, and the material that reads them.
 */

/**
 * Whether a classic glove reads a texture as sRGB. The shader's table says so for each texture, but its classic
 * combos convert the pattern's colour from sRGB themselves when the pattern is the colour (g_nPatternMode 2 and 3:
 * Hydra Gloves | Case Hardened, Specialist Gloves | Fade and Marble Fade). Read as sRGB as well, it would be
 * converted twice: darker and more saturated (Case Hardened's pale blue and gold as deep blue and dark orange). As a
 * palette mask (modes 0 and 1) the pattern isn't converted by the shader and follows the table, as before.
 */
export function classicTextureSrgb(name: string, tableSrgb: boolean, patternMode: number): boolean {
  if (name === 'g_tPattern' && patternMode >= 2) return false
  return tableSrgb
}

/**
 * Where the glove compositor finds each normal texture's two encoded channels. The game stores its normals
 * hemi-octahedral and the compositor decodes them so: x + y - 1 and x - y from r and g, or from a and g for the newer
 * gloves' surface and substrate normals (their r and b hold two roughness values: SURFACE_NORMAL_READ).
 */
export const GLOVE_NORMAL_LAYOUT: Record<string, 'xy' | 'wy'> = {
  g_tNormal: 'xy', g_tDetailNormal: 'xy', g_tDamageNormal: 'xy', g_tSurfaceNormal: 'wy', g_tSubstrateNormal: 'wy',
}

/**
 * An RGB normal texel (as the export writes the game's normal textures: x, y, z, green pointing up the image) → the
 * game's two hemi-octahedral channels, which its decode turns back into the same normal. Scalar statements, written once
 * for the GLSL (and run as they are by the tests).
 */
export const HEMI_OCT_STEPS: [string, string][] = [
  ['x', 'r * 2.0 - 1.0'], ['y', 'g * 2.0 - 1.0'], ['z', 'max(b * 2.0 - 1.0, 0.0)'],
  ['l', 'max(abs(x) + abs(y) + z, 0.000001)'],
  // 128/255 is the game's zero: its decode subtracts 1.00392162 (256/255) from the sum of the two.
  ['e1', '(x + y) / l * 0.5 + 0.50196078'], ['e2', '(x - y) / l * 0.5 + 0.50196078'],
]

/**
 * The newer gloves' surface and substrate normals as the compositor reads them (r, g, b, a), from an exported texel
 * (r, g, b, a) and HEMI_OCT_STEPS' e1 and e2. The game stores them with two roughness values in r and b (the
 * compositor's anisotropic roughness) and the normal in a and g. The export (VRF 20.1) decodes them like the other
 * hemi-octahedral textures, from r and g: an RGB normal of (r, g), b moved to alpha, a dropped. So r and g come back
 * through the encoding (e1, e2), b is the alpha, and a, half the normal, isn't in the file: it is read flat (128/255,
 * the game's zero), not as the roughness that came back in its place (which leaned the textiles' normals, suede's by
 * about 66°).
 */
export const SURFACE_NORMAL_READ: [string, string, string, string] = ['e1', 'e2', 'a', '0.50196078']

const HEMI_OCT_GLSL = `vec2 hemiOct(vec3 c) {
  float r = c.r, g = c.g, b = c.b;
${HEMI_OCT_STEPS.map(([name, expr]) => `  float ${name} = ${expr};`).join('\n')}
  return vec2(e1, e2);
}
vec4 normalXY(vec4 t) { return vec4(hemiOct(t.rgb), t.ba); }
vec4 normalWY(vec4 t) {
  float a = t.a;
  vec2 e = hemiOct(t.rgb);
  float e1 = e.x, e2 = e.y;
  return vec4(${SURFACE_NORMAL_READ.join(', ')});
}
`

/**
 * The export writes the game's normal textures as plain RGB normals, but the glove compositor decodes its normal inputs
 * as the game stores them (GLOVE_NORMAL_LAYOUT). Read straight, an RGB normal comes out mirrored across a diagonal and
 * flattened: raised dots (Driver Gloves | Plum Quill's quills) lit from below, like pits. Every sample of a normal
 * texture is re-encoded to the game's layout, so the compositor's blends and decodes see what they do in the game.
 */
export function gloveNormalInputs(frag: string): string {
  const call = new RegExp(`\\b(?:texture|textureGrad|textureLod)\\((${Object.keys(GLOVE_NORMAL_LAYOUT).join('|')})\\b`, 'g')
  let out = '', from = 0
  for (let m = call.exec(frag); m; m = call.exec(frag)) {
    let depth = 0, end = m.index + m[0].length - m[1].length - 1
    for (; end < frag.length; end++) {
      if (frag[end] === '(') depth++
      else if (frag[end] === ')' && --depth === 0) break
    }
    const wrap = GLOVE_NORMAL_LAYOUT[m[1]] === 'wy' ? 'normalWY' : 'normalXY'
    out += frag.slice(from, m.index) + `${wrap}(${frag.slice(m.index, end + 1)})`
    from = end + 1
    call.lastIndex = from
  }
  if (!from) return frag
  return (out + frag.slice(from)).replace('void main()', HEMI_OCT_GLSL + '\nvoid main()')
}

/**
 * The cloth mask and the specular intensity per texel, from the compositor's metalness output (m: metalness in y, cloth
 * in z, both pre-linearized as the game writes them). The glove renders with csgo_character, whose cloth shading
 * (g_bClothShading, feature F_CLOTH_SHADING) takes its mask as m.z · (1 − m.y) and, where it is 1, drops the GGX lobe
 * and its multi-scatter compensation for a Charlie sheen. A specular intensity of 0 does both in three.js (its F0 and
 * F90 are then 0). Leather, rubber and metal (mask 0) keep GGX with F0 0.04. GLSL the resolve runs, plain enough for the
 * tests to run as it is.
 */
export const CLOTH_STEPS: [string, string][] = [
  ['metal', 'clamp(cv(m.y), 0.0, 1.0)'],
  ['cloth', 'clamp(cv(m.z), 0.0, 1.0) * (1.0 - metal)'],
  ['specular', '1.0 - cloth'],
]

/**
 * The sheen's colour per texel, csgo_character's cloth F0: saturate(g_flSheenTintColor · √albedo · g_flSheenScale),
 * where the glove is cloth (albedo linear, a vec3 in the resolve). The √ gives cloth its pale, less saturated look in the
 * game, and a large scale clips it toward white (Sport Gloves | Occult's 4: a pale pink sheen over the deep red).
 */
export const SHEEN_COLOR = 'clamp(tint * sqrt(max(albedo, 0.0)) * scale, 0.0, 1.0) * cloth'

/**
 * The sheen's roughness is the composited roughness, which three.js squares into α as the game does (α = r²). three's
 * Charlie distribution is tabulated from 0.07; the game floors α at 1e-5 (r ≈ 0.003). No glove's cloth is that smooth.
 */
export const SHEEN_ROUGHNESS_FLOOR = 0.07

/** A material's g_flSheenTintColor (sRGB) as the linear tint the resolve multiplies by: white when it has none. */
export function sheenTint(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length < 3 || !value.slice(0, 3).every((x) => typeof x === 'number')) return [1, 1, 1]
  return value.slice(0, 3).map((x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number]
}

/**
 * The game's outputs (one render target per F_OUTPUT_MODE) → albedo, normal map, ORM, cloth (pre-linearized values
 * undone). ORM holds the composited roughness again in its alpha, for the sheen; the cloth map holds the sheen colour and,
 * in its alpha, the specular intensity (CLOTH_STEPS, SHEEN_COLOR).
 */
export const GLOVE_RESOLVE = `precision highp float;
uniform sampler2D uAlbedo; uniform sampler2D uNormal; uniform sampler2D uMetal; uniform sampler2D uAo;
uniform float uSheenScale;
uniform vec3 uSheenTint;
in vec2 vUv;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oNormal;
layout(location = 2) out vec4 oOrm;
layout(location = 3) out vec4 oCloth;
float cv(float l) { return l <= 0.0031308 ? l * 12.92 : 1.055 * pow(l, 1.0 / 2.4) - 0.055; }
void main() {
  vec3 albedo = texture(uAlbedo, vUv).rgb;
  vec4 n = texture(uNormal, vUv);
  // hemi-octahedral normal (x, y) → vector. Its y points up the image; three.js reads green along the glove models'
  // bitangent, which points down it: y is negated.
  float a = cv(n.x) * 2.0 - 1.0, b = cv(n.y) * 2.0 - 1.0;
  vec2 p = vec2(a + b, a - b) * 0.5;
  vec3 nn = normalize(vec3(p, 1.0 - abs(p.x) - abs(p.y)));
  vec4 m = texture(uMetal, vUv);
  float rough = cv(n.z);
${CLOTH_STEPS.map(([name, expr]) => `  float ${name} = ${expr};`).join('\n')}
  vec3 tint = uSheenTint;
  float scale = uSheenScale;
  vec3 sheen = ${SHEEN_COLOR};
  oAlbedo = vec4(albedo, 1.0);
  oNormal = vec4(vec3(nn.x, -nn.y, nn.z) * 0.5 + 0.5, 1.0);
  oOrm = vec4(cv(texture(uAo, vUv).x), rough, metal, max(rough, ${SHEEN_ROUGHNESS_FLOOR.toFixed(2)}));
  oCloth = vec4(sheen, specular);
}`

export interface GloveMaps<T> { albedo: T; normal: T; orm: T; cloth: T }

/**
 * The MeshPhysicalMaterial's parameters over the resolved maps: GGX where the specular intensity (the cloth map's alpha)
 * says so, and three.js's Charlie sheen with the cloth map's colour and the ORM's roughness (its alpha) where the glove
 * is cloth, as csgo_character's cloth shading lights it.
 */
export function gloveMaterialParameters<T>(maps: GloveMaps<T>) {
  return {
    map: maps.albedo, normalMap: maps.normal, aoMap: maps.orm, roughnessMap: maps.orm, metalnessMap: maps.orm, roughness: 1, metalness: 1,
    sheen: 1, sheenColor: 1, sheenColorMap: maps.cloth, sheenRoughness: 1, sheenRoughnessMap: maps.orm,
    specularIntensityMap: maps.cloth,
  }
}

const SHEEN_ENERGY = 'float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );'

/**
 * three.js darkens everything under its sheen by 1 − 0.157 · max(sheen colour) (its energy compensation). The game keeps
 * cloth's Lambert diffuse whole under the sheen: at Occult's near-white sheen three's would take 16% off the velvet.
 */
export function keepBaseUnderSheen(fragmentShader: string): string {
  if (!fragmentShader.includes(SHEEN_ENERGY)) throw new Error('three.js\'s sheen energy compensation not found: check the physical shader')
  return fragmentShader.replace(SHEEN_ENERGY, 'float sheenEnergyComp = 1.0;')
}

/**
 * A newer glove's g_fWearProgress (and g_flWearAmount) for a float: the float as it is. The shader's own expression
 * (SrgbLinearToGamma) encodes it: 0.15, 0.37 and 0.6 reach the composite as 0.42, 0.64 and 0.79, as skinshotter's
 * composites of Brocade Flowers show. Encoded here as well, the wear doubled near factory new (0.06 drawn at 0.56).
 */
export const gloveV2WearParam = (float: number): number => Math.max(0, float)
