# Asset format

What the viewer (`viewer/`) loads, and in what shape, worked out from its loading code and checked against files our pipeline builds. Everything is fetched from the **asset base** (`VITE_ASSET_BASE`, default `/assets/`; the dev server serves it from `C:/cs2-data/extracted/web`, see `viewer/vite.config.ts`).

```
<asset base>/
  extracted/viewer/          the viewer's own data (VIEWER_DATA)
    index.json               catalog: items and skins
    items/<item>.json        one per knife / gloves
    kits/<kit>.json          one per paint kit
    texture_average.json     { [texture file]: [r, g, b, a] }: the vtex Reflectivity of the newer gloves' textures (TextureAverageColor)
    agents.json              agents and their models
    firstperson/             poses, skeletons, clips
    shaders/                 the game's compositing shaders, converted (customweapon.json, cw_<id>.frag.glsl, customglove.json, cg_<id>.frag.glsl)
    maps.json, scenes.json   inspect maps (optional; Vertigo is the default)
    maps/, backgrounds/      their environments and backgrounds
    stickers.json, charms.json, pins.json, patches.json, pets.json, pets/anim_index.json, agent_patches.json   out of scope: empty stand-ins
  extracted/game/            decoded game files at their game paths (GAME_ROOT)
    <model>.glb
    <texture>.png | .exr
```

All paths inside the JSON are relative to `extracted/game/` unless noted. Every file under `extracted/` is derived from the game and stays out of git.

## Models (`.glb`)

- One glTF node per mesh, named `<model path>.vmdl_c.<mesh name>` (for example `…/weapon_knife_karambit.vmdl_c.body_legacy`). The viewer matches a draw-call list to a node by the **end** of its name (`nameDrawCalls` in `lib/viewer/geometry.ts`), after three.js strips `.`, `/` and `:`.
- One primitive per draw call, in the order of the draw-call list. Materials are not used.
- Metres, Y up: glTF = (Source y, z, x) × 0.0254.
- `JOINTS_0` / `WEIGHTS_0` index the **model skeleton in the JSON**, bone for bone (no glTF skin is needed or read); weights sum to 1. Skinning is done on the CPU (`lib/viewer/firstperson.ts`).
- Only the Meshopt decoder is configured: no Draco, no KTX2.

## Textures

- `.png` paths in the JSON; the viewer tries `<name>.webp` first, then the `.png` (`lib/viewer/textures.ts`). `flipY = false`, repeat wrapping.
- `pipeline/compress.mjs` writes the WebPs: albedos (draw calls' `color`, the knives' composite colour) lossy at
  quality 90 with lossless alpha; every other texture near-lossless (they pack data in all four channels, which lossy
  WebP would mix); the RGB under zero alpha is kept; textures over 2048 are halved (the compositors render at 2048).
  Hosting needs only the WebPs.
- Decoded unpremultiplied, so the RGB under zero alpha survives: `createImageBitmap` with `premultiplyAlpha: 'none'`,
  or an `<img>` where the browser ignores that option (Safari and every iOS browser; checked at runtime by
  `bitmapsKeepAlpha()` in `lib/viewer/textures.ts`; see the roadmap, "Safari").
- Float textures (the weapons' position maps) are `.exr`, loaded as is.
- sRGB or linear is decided by the caller: base colours, grunge and AO are sRGB; normals, masks, roughness, wear are linear. Normal textures are RGB normals as VRF decodes them (x, y, z, green pointing up the image), roughness in alpha where packed. The newer gloves' surface and substrate normals are the exception: the game stores two roughness values in their r and b and the normal in a and g, but VRF 20.1 decodes them like the other hemi-octahedral textures, from r and g, so the PNG's RGB is a normal of the game's (r, g), its alpha the game's b, and the game's a (half the normal) is dropped (below, `shaders/`). The exported models' tangent frames have their bitangent pointing down the image, so three.js reads those textures with green negated (`gameNormalScale`, `lib/materials/normal-map.ts`); the gloves' resolve negates it itself. For the compositing shaders, each texture follows the shader's own `SrgbRead` flag (`ps[name].srgb` in the shader table), the pattern being sRGB only for paint styles 6 and up. A classic glove's pattern is read as stored when it is the colour (`g_nPatternMode` 2 and 3: Case Hardened, Fade, Marble Fade), since those combos convert it from sRGB themselves (`lib/materials/glove-look.ts`).
- Classic glove kits keep their material's `.vtex` paths; the viewer swaps `.vtex` for `.png`.

## `index.json`

```ts
{ items: { [item]: { displayName, type, glb: boolean, meshes: string[], defindex } },
  skins: { item, kit, name, paintIndex, style /* F_PAINT_STYLE, null for gloves */, shader, rarity, floatMin, floatMax, render }[] }
```

## `items/<item>.json`

```ts
{ name /* weapon_knife_karambit, specialist_gloves */, displayName, type, class, glb,
  meshes: { [mesh]: DrawCall[] }, stickerSlots: [], keychainAnchors: [] }

DrawCall {
  material /* .vmat path */, shader?, missing?, sticker?,
  color, normal, rough /* the material's g_tMetalness */, ao, aniso?, tint? /* sRGB */,
  leftAttr? /* glove hand material with the "left" attribute */,
  composite?: { uvScale, weaponLength, separateChannels, ao, color, masks, rough, pos /* .exr */, surface }  // the weapon's composite_inputs
}
```

- `composite.uvScale` and `composite.weaponLength` are the composite inputs' `g_flUvScale1` and `g_flWeaponLength1`. The
  composite's expressions size the pattern, wear and grunge (for paints without `g_bIgnoreWeaponSizeScale`) by
  `g_flWeaponLength1 / 36`; which value the game gives them depends on the paint style:
  - Spray paint and airbrush (`F_PAINT_STYLE` 2 and 5) project the pattern from the position map, which is normalized to
    the knife's size, and `weaponLength` is the knife's length in inches: they keep `weaponLength` (checked against Shadow Daggers |
    Scorched in game).
  - The other styles sample the pattern by UV, and the game sizes them by `g_flUvScale1` (checked against in-game
    pictures of the Gut Knife and renders of three other knives): the viewer gives the composite `uvScale × 36` as its
    weapon length, so its `weaponLength / 36` expressions give `uvScale`. `weaponLength` is used when a knife has no
    `uvScale`.

- Knives: the mesh used is `body_hd`, else `body_legacy` (`kit.legacyModel`), else the first mesh matching `body`.
- Gloves: only meshes whose name contains `viewmodel` are used; a primitive is a hand when its material is `glove_<name>_left|right`, the arm when it starts with `bare_arm`.

## `kits/<kit>.json`

```ts
{ name, displayName, index, rarity, floatMin, floatMax, legacyModel, shader, style,
  params: { [var]: number | number[] },     // the paint material's values and the loose variables' defaults
  textures: { [var]: path },
  rolls: { var, min?: number[], max?: number[], fixed? }[],   // the seed's rolls, in the game's order
  rollGroups?: { seed, vars: string[], when: { container, var, value, not }[] }[],
  passes?: { [target]: KitLayer[] }, materialLayers?: KitLayer[], compositor? }

KitLayer = { params, textures }                 // values
         | { container: 'composite_inputs' | 'target' }   // the item's own containers, resolved at runtime
         | { copy: [alias, property, target] }
```

`kits/vanilla.json` is the finish of a knife without a paint kit (Combo Skin's vanilla knives): paint index 0, no
shader or style, only the weapon-wide wear and grunge (the viewer's `bare` style samples them and paints nothing, so the
model's own materials show). Every knife lists it in `index.json`.

Which path a kit takes:

| Kit | Path | Needs |
| --- | --- | --- |
| `csgo_customweapon.vfx` with `passes.g_tColor` and `passes.g_tMetalness`, and a `composite` on the item's draw call | the game's weapon compositor (`lib/materials/composite.ts`) | `shaders/customweapon.json`, `shaders/cw_<combo>.frag.glsl` |
| `csgo_customweapon.vfx` without passes | the hand-ported paint styles (`lib/materials/weapon.ts`) | pattern, masks, position, surface per style |
| `csgo_customglove.vfx`, no `compositor` (classic: Crimson Kimono) | the game's glove compositor, combo from the paint's features (0, or 2 with anisotropic gloss) | `shaders/customglove.json`, `shaders/cg_<combo>.frag.glsl` |
| `csgo_customglove.vfx` with `compositor` and `passes.g_tColor` (newer gloves, `gloves/paints/volatile_02/`) | the same compositor, combo 7 (3 without `F_TINT_ID`), its pass from the compositor template and the paint (a loose resource-material variable in the vcompmat) | the same files, `texture_average.json` |

The passes and layers mirror the kit's `.vcompmat` (and the `_shared_paint_generic.vcompmat` it includes): each `GENERATE_TEXTURE` mutator becomes a pass starting from its initial container, `COPY_MATCHING_KEYS` / `COPY_PROPERTY` / `SET_VALUE` become layers, and the `RANDOM_ROLL_INPUT_VARIABLES` mutator gives `rolls`.

## `shaders/` (the compositing shaders)

Built by `pipeline/shader-dump` and `pipeline/convert-shaders.mjs`; derived from the game's shaders, never committed.

```ts
// customweapon.json, customglove.json
{ shader, features: string[], static: string[] /* static combos, S_PAINT_STYLE first */, sets?: string[],
  ps: { [var]: { default: number[], elements, int?, srgb?, expr?: Instr[] } }, vs: { … } }
Instr = [byteOffset, op, ...args]   // the game's parameter expressions, run by lib/materials/composite-expr.ts

// the first line of each cw_<id>.frag.glsl / cg_<id>.frag.glsl: the combo's info
// combo { values, uniforms: [name, glslType][], textures: string[], inputs: { [location]: varying }, sets: string[], packs?: { [array]: string[] } }
```

- A combo's info rides on its shader's first line (`lib/materials/composite.ts`, `loadCombo`): a combo costs one
  request, and the weapon table is 44 KB instead of 1.5 MB with all 1144 combos. A table with `combos` (the older
  format) still loads.

- `packs`: textures the converter pairs into one array to stay under 16 (`g_tPaintMetalnessRoughness`: the paint's
  metalness and roughness, in the 8 weapon combos that would sample 17). Arrays of arrays (GLSL ES 3.10) are flattened.
- Combo id: mixed radix over `static`, 9 values for `S_PAINT_STYLE`, 2 for every other (the game's own numbering).
- Fragment shaders: GLSL ES 3.00 without `#version`, plain `uniform` declarations, one output, inputs named as `combo.inputs` (the vertex shaders are rebuilt in the viewer's code). Layer families of 4 textures (glove detail, grunge, damage…) are packed into `sampler2DArray`s to stay under WebGL's 16 textures.
- The glove compositor runs once per output mode (albedo, normal, metalness, AO) and is resolved into the material's maps (`lib/materials/glove-shared.ts`, `glove-look.ts`): where its cloth output says the glove is fabric (and not metal), the material drops the GGX specular and lights it with a sheen of colour saturate(tint · √albedo · `g_flSheenScale`) at the composited roughness, as the game's `csgo_character` cloth shading does.
- The glove compositor decodes its normal inputs hemi-octahedral, as the game stores them (from r and g; from a and g
  for the newer gloves' surface and substrate normals), but the export writes them as RGB normals: each sample is
  re-encoded to that layout as it is read (`gloveNormalInputs` in `lib/materials/glove-look.ts`). For the newer gloves'
  surface and substrate normals the encoding gives back the game's r and g (their RGB is VRF's normal of those two): the
  compositor gets r and g from it, b from the PNG's alpha (r and b are its two roughness values) and a, which the export
  dropped, flat (128/255) (`SURFACE_NORMAL_READ`).

## `agents.json`

```ts
{ agents: { id /* customplayer_t_map_based */, index, name, model, team: 't' | 'ct', rarity }[],
  models: { [model]: { glb, body, skeleton: ArmsSkeleton, drawCalls: { [mesh]: DrawCall[] } } } }
```

`glb` is `<model>.fp.glb`, the model with only its `firstperson_*` meshes (Ricksaw: 0.7 MB instead of 3.3 MB), loaded
by first person; `body` is the whole model, for the third-person agent view (its body's textures are built only with
`"agentBodies": true` in `items.json`).

First person uses the mesh groups `firstperson_sleeves` (always) and `firstperson_default_gloves_arms` (when no skin gloves; its `bare_arm` material gives the skin colour under skin gloves). A model without `firstperson_sleeves` (Ricksaw: bare forearms) draws no sleeves. The default agent is `customplayer_ctm_st6_varianti` (Lt. Commander Ricksaw | NSWC SEAL).

## `firstperson/`

| File | Required | Content |
| --- | --- | --- |
| `index.json` | yes | `{ [item]: poseFile }` |
| `<poseFile>` | yes | `{ clip, viewmodel: BonePose, weapon?: BonePose & { skeleton } }` with `BonePose = { bones, parents, pose: [t[3], q[4] xyzw, scale][] }`: the knife's idle, first frame, on the viewmodel skeleton (must have `wpn`, `wpnHand_L/R`); `weapon`: the knife's own track (its `.vnmskel`), rooted at `wpn` |
| `arms.json`, `arms_models.json` | yes / optional | `ArmsSkeleton` of the glove models (`{ [vmdl]: … }` for models with their own bone order) |
| `idle_index.json` + `idle/*` | optional | keyed by pose file; `InspectClip` looped |
| `inspect_index.json` + `inspect/*` | optional | `{ [item]: file }`; `InspectClip = { clip, duration, frames, viewmodel: { bones, parents, tracks: [translations, rotations][] }, weapon? }` (one value, or one per frame; `weapon` as `viewmodel` plus `skeleton`, the knife's track) |
| `weapon_binds.json`, `weapon_skeletons.json` | optional | `{ [item]: [t, q] }`: the model-space bind of the bone the knife hangs from (`weapon_offset`); `{ [glb path]: ArmsSkeleton }`: the knife model's skeleton, to pose it on its track |
| `attack_index.json` + `attack/<item>/<name>.json` | optional | `{ [item]: { name, file }[] }`: the knife's swings, `light_miss1`, `light_miss2` (the light swing, alternating) and `heavy_miss1` (the heavy one), each an `InspectClip` (below), fetched when first played |
| `idle_moves_index.json` + `idle_moves/<item>/<name>.json` | optional | `{ [item]: { name, file }[] }`: the knife's idle moves (`idle2`: the clips its graph's IdleBreaker picks besides the breathing idle), each an `InspectClip`; knives without moves are left out. Fetched once the live idle starts (not for screenshots, nor with reduced motion). Missing (an older release): the knife only breathes |
| `inspect_choices.json` + `inspect/<item>/<name>.json` | optional | `{ [item]: { name, file, weight }[] }`: the inspects the knife's graph chooses from, at random by `weight`, `lookat01` first (its file is `inspect_index.json`'s; then `lookat02`, `lookat03`), each an `InspectClip`, files under `inspect/`; knives with one inspect are left out. Fetched once the live idle starts (not for screenshots). Missing (an older release): always `lookat01` |
| `inspect/gloves_deploy.json`, `inspect/gloves_anim.json` | optional | the glove inspect, fetched only when `inspect_index.json` lists `gloves_deploy` and `gloves_anim` (not built yet) |

`ArmsSkeleton = { bones, parents /* -1 root, parents first */, pos: number[3][], rot: number[4][] /* parent space, Source inches */, twists? }`.

Skeletons and clips are in Source space (x forward, y left, z up, inches); meshes are in glTF space.

## Inspect maps

Built by `pipeline/build-maps.mjs` (Vertigo so far). The studio background needs no files. An inspect map needs:

| File | Content |
| --- | --- |
| `maps.json` | `{ id, name, hdr, thumb }[]`: the maps on offer |
| `maps/<id>.hdr` or `maps/<id>.exr` | the environment (reflections): the vanity scene's baked cubemap as an equirectangular EXR, half-float RGB with ZIP compression (Vertigo 1024×512: 1.4 MB) |
| `backgrounds/<id>-<width>.webp`, `backgrounds/<id>.mp4` or `backgrounds/<id>.jpg` | drawn behind the canvas: a still screenshot taken in game (Vertigo: the user's own, 3840×2160) as WebP in the widths its scene lists, the smallest covering the canvas on the visitor's screen (at most 2× pixel ratio) is loaded; without those a pre-rendered video, else the JPEG |
| `scenes.json` | `InspectSceneData[]` (`lib/viewer/inspect-scene.ts`): with `glb: null` only the lights and cameras are used |

The `scenes.json` entry for a still background: `background` (`{ widths, aspect }`: the WebP widths, 960 to 3840, and the screenshot's aspect), `camera` (the eye: origin, level, its `forward` turned `viewYaw` from the sun), `exposure` (the middle of the post volume's range), and `weapon` with one camera (`"3"`, the same), `sun` (`light_environment`: `direction` where its light travels in glTF axes, `color` sRGB 0–1, `brightness`) and `ambientCube` (+X, −X, +Y, −Y, +Z, −Z radiance: the sky colour × intensity ÷ π above, the sky ambient bounce below, their mean at the sides). In first person the item is lit by the sun and the ambient cube; the environment only reflects.

## Hosting (phase 3)

The assets go on Cloudflare R2 behind its CDN with long cache lifetimes, so a URL must never change meaning: once a
browser or the CDN has a file under a name, that name always holds those bytes. Paths keyed only by game path don't
give that (a CS2 update can change `weapon_knife_karambit.glb` in place), nor do the viewer's JSON files (rebuilt with
every update). The layout, as `pipeline/hosting.mjs` computes it (`C:\cs2-data\extracted\work\hosting\manifest.json`):

```
https://assets.combo.skin/              the R2 bucket combo-skin-assets (pipeline/upload.mjs)
  g/<game path>.<sha256, 12 hex>.<ext>   every model (.glb), texture (.webp) and EXR, named by its content
  r/<release>/                           one build's viewer data: the JSON, the compositing shaders, the maps
  release.json                           { "release": "<release>" }: the current release
```

- **`g/`, content-hashed.** A file's name includes the first 12 hex digits of its SHA-256, so a changed file gets a new
  name and an unchanged one keeps its name across builds. Files many combos use are one file each, stored and uploaded
  once and cached once by visitors: the weapon grunge and wear (every knife finish), each glove model's textiles and
  textures (every finish of that glove), each agent's arms (every combo with that agent), shared paint textures (the
  Doppler phases share most of theirs).
- **`r/<release>/`, versioned.** The viewer's JSON, the shader tables and GLSL and the map data change together, so they
  go up as one folder; `<release>` is a hash of that folder's contents and of the `g/` names it uses, so a rebuild with
  nothing changed gives the same release and uploads nothing. Inside it, the JSON names game files by their `g/` key
  (rewritten from game paths when publishing, object keys too, as in `texture_average.json` and
  `firstperson/weapon_skeletons.json`; a texture's `.png` or `.vtex` becomes its hashed `.webp`, so the viewer's
  WebP-first lookup asks for it directly and no PNG is hosted). The release is a hash of the files as published.
- **`release.json`, the pointer.** The one file that changes: uploaded last, so it never names a release whose files
  aren't all there. The viewer reads it once at start-up, so a CS2 update needs no viewer deploy.
- **Cache headers**: `g/` and `r/` are immutable: `Cache-Control: public, max-age=31536000, immutable` (nothing there
  is ever overwritten); the pointer `public, max-age=60`, so a new release reaches pages within a minute. Old releases
  stay up, so pages already open keep working; unused `g/` files can be deleted once no kept release names them.
- **How the viewer finds it** (`viewer/src/lib/asset-layout.ts`): with an absolute `VITE_ASSET_BASE`
  (`https://assets.combo.skin`) it reads `<base>release.json` and loads the viewer data from `<base>r/<release>/`; game
  files by the keys the JSON gives (`<base>g/…`). `VITE_ASSET_RELEASE=<release>` pins a release in the build instead
  (no pointer request: for a viewer change that needs new data, or the screenshot worker); `VITE_ASSET_RELEASE=local`
  keeps the local layout. A relative base (`/assets/`, the dev server and `vite preview`) is the local layout:
  `extracted/viewer/` and `extracted/game/`, game paths as built.
- **Not hosted**: the agents' third-person bodies (`agents.json` `body`, 63 models) and the stand-ins for stickers,
  charms, pins, patches and pets: the hosted viewer shows combos in first person and the orbit view, not the agent
  view.
- **Content types**: `.webp` `image/webp`, `.glb` `model/gltf-binary`, `.exr` `image/x-exr`, `.json`
  `application/json`, `.glsl` `text/plain`. The CDN compresses JSON and GLSL on the way out; WebP and EXR are compressed
  already.

Totals for the full catalog (build of 2026-11-06, release `3de0d6e58111` as uploaded; WebP for every texture, no PNG):

| Kind | Files | Size |
| --- | ---: | ---: |
| Knife finishes (paint textures) | 84 | 117.9 MB |
| Weapon grunge and wear (every knife finish) | 6 | 8.1 MB |
| Knife models | 20 | 12.6 MB |
| Knife textures (the models' own: colour, normal, composite inputs) | 149 | 111.5 MB |
| Glove finishes (paint and pattern textures) | 433 | 243.6 MB |
| Glove models | 8 | 9.0 MB |
| Glove textures (the models' own) | 44 | 17.2 MB |
| Agent arms (63 agents: first-person models and textures) | 210 | 192.9 MB |
| Shaders (1,152 weapon and 6 glove compositor combos, two tables) | 1,160 | 19.7 MB |
| Viewer data (JSON, as published) | 279 | 12.3 MB |
| Maps (Vertigo: environment, backgrounds, scene) | 8 | 2.1 MB |
| **All** (plus `release.json`, 26 bytes) | **2,401** | **746.8 MB** |

Of the game files, 329 (223.8 MB) are used by more than one item or finish and are stored once. A file counts under the
first kind that uses it, in the table's order of building (models, their textures, the shared grunge and wear, finishes,
agents). One combo still downloads 30 to 35 MB the first time; the next combo with the same gloves or agent fetches
only what differs.
