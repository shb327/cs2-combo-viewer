# Roadmap

Each phase ends with something that runs. Later phases are rough and will change.

| Phase | Result | Status |
| --- | --- | --- |
| 0. Research | How existing viewers work and where the data lives ([landscape](landscape.md), [how it works](how-it-works.md)) | Done |
| 1. Pipeline spike | Our own pipeline feeding the ChainSkins-based viewer: Karambit \| Doppler (Ruby) in Specialist Gloves \| Crimson Kimono, first person, Terrorist arms | Done |
| 2. One combo, right | The phase 1 combo matching the game side by side, with the inspect animation, on Vertigo. In parts A to D (below), one branch and pull request each | Done |
| 3. Coverage | Every knife and glove finish; the full asset pipeline; hosting. In parts A (build everything) and B (hosting) | Done |
| 4. Embed API | The viewer in an iframe, driven by `postMessage`, used from a Combo Skin test page ([embed.md](embed.md)) | Done |
| 5. Screenshots | Headless rendering of a combo to images (Ricksaw on Vertigo, or the combo's own agent): the worker ([worker/](../worker/README.md)) | In review |
| 6. Polish | Map and agent choice for visitors, attack animations, performance on low-end devices: protocol version 2 of the embed, in parts A (protocol) and B (attacks) | Done (the site's window is next) |

## Decisions

- Start from the MIT-licensed ChainSkins viewer (React, TypeScript, Vite, three.js, WebGL2), imported as a filtered copy into `viewer/` (see `viewer/UPSTREAM.md`).
- The pipeline builds on the ValveResourceFormat library (C#, `pipeline/shader-dump`) and Node scripts.
- The game's own compositing shaders are used, exported per static combo and converted to WebGL2; the generated code stays with the assets, out of git.
- Default view and every combo screenshot: Lt. Commander Ricksaw | NSWC SEAL (a CT agent, bare dark forearms) on Vertigo,
  unless the combo passes its own agent. Until phase 2B the default was the Default T Agent (Phoenix), whose light arms
  didn't match the reference. Visitors will later choose the map and the agent, so the viewer's map, agent and viewmodel
  support stays.

## How an agent is chosen

- Built agents are listed in `pipeline/items.json` (`agents`, by item name from `items_game.txt`: Ricksaw is
  `customplayer_ctm_st6_varianti`, model `agents/models/ctm_st6/ctm_st6_varianti.vmdl`). Only built agents can be shown.
- Default: `DEFAULT_AGENT` in `viewer/src/lib/data/agents.ts` (`customplayer_ctm_st6_varianti`), the same in the app and
  the embed.
- The combo embed (phase 4): `agent=<item definition index>` in its URL or in `cs3d:load`'s combo; empty is the
  default ([embed.md](embed.md)).
- Per load (the older item embed): the embed's `loadout_agent=<id>` URL parameter, or `loadout_agent` in the options of `cs3d:load` /
  `cs3d:set`; in the app, `fpa=<id>` (else the visitor's last pick, else the default). A combo screenshot passes its
  own agent this way (for example to show custom sleeves).
- First person draws the agent's `firstperson_sleeves` (Ricksaw has none) and, under skin gloves, the glove model's arm
  in the agent's skin (`bare_arm_*` from `firstperson_default_gloves_arms`; Ricksaw: `bare_arm_135`).

## Phase 1: what was learned

- **ChainSkins' repository contains game-derived files** (a generated glove shader, the game's item icons). They were left out of the import; the viewer now loads every generated shader from the asset folder at runtime.
- **The viewer needs the game's compositing shaders as generated code**, not only its hand-written ports: the weapon compositor (`csgo_customweapon`, 1152 static combos) and the glove compositor (`csgo_customglove`, 6). Source 2 Viewer's command-line tool only dumps one variant, so `shader-dump` uses the library to export every combo with its parameter table and expressions. The converter's output compiles in WebGL2 with three changes: the uniform block flattened, separate textures and samplers merged, layer families packed into texture arrays (WebGL allows 16 textures, the glove shader uses 21 to 37). 8 weapon combos need 17 textures and are skipped for now.
- **Kits are vcompmats**, not just materials: `weapons/paints/**/<kit>.vcompmat` and `gloves/paints/<kit>.vcompmat`, each including a shared `_shared_paint_generic.vcompmat` that defines the passes and the seed's rolls. Their structure maps directly onto the viewer's kit layers. `vmt_path` in `items_game.txt` is out of date for gloves, and a kit's `style` can differ from its material (Ruby: 5 in items_game, `F_PAINT_STYLE 4` in the material; the material is what renders).
- **Crimson Kimono is a classic glove** (combo 0). The classic glove code was moved onto the same machinery as the newer gloves, with every parameter (including the colour-adjust matrices) evaluated from the game's own expressions.
- **Models export cleanly**: node names, draw-call order, units and joint indices are what the viewer expects. The default Terrorist (Phoenix) has `firstperson_sleeves` and `firstperson_default_gloves_arms` mesh groups; the knife's idle clip runs on `viewmodel.vnmskel`.
- **Inspect maps need a rendered video** of the map from the inspect camera (`backgrounds/<id>.mp4`), which the game files don't contain.
- Sizes as PNG (no WebP yet): Karambit model 1.0 MB + 9.2 MB textures; Doppler (Ruby) 16.6 MB; Specialist Gloves model 1.2 MB + 9.6 MB; Crimson Kimono 34.4 MB; Terrorist arms model 1.9 MB + 31.8 MB textures; all shaders 22 MB.

## Phase 2: parts

Phase 2 is split into parts, one branch and one pull request each. Every check uses Specialist Gloves | Crimson Kimono at
pattern seed 269 holding Karambit | Doppler (Ruby), Ricksaw (the reference's agent; Terrorist in part A), against reference screenshots taken in game. The
screenshots live in `C:\cs2-data\reference` (never in git): `kimono-seed269.jpg` (1280×676, the reference, taken on another
map) and `vertigo-background.jpg` (3840×2160, Vertigo with no hands, weapon or HUD).

### A: the gloves right, on Vertigo (branch `phase-2a-gloves`)

Fixed:

- **Pattern far too large and the same for every seed.** Not the scale or the rolls: `GloveFinish.update` set the fragment
  shader's uniforms (with the seed's `g_vPatternTexCoordXform0/1`), then evaluated the vertex stage's variables, which share
  those two names, and three.js shares one uniform between both stages: the seed's placement was reset to the vertex table's
  default (identity), so the pattern was drawn at scale 1 instead of 2.3, unrotated and unshifted. Names the fragment shader
  declares now keep their value. The game's own icon (`panorama/images/econ/default_generated/specialist_gloves_…_light_png`)
  was a second reference for the lattice size.
- **Hands too small and too low.** `viewmodel_fov` is now the horizontal angle on a 16:9 screen (68 → 41.6° vertical); the
  vertical reading (68) and the horizontal-at-4:3 one (53.6°) both drew the hands 1.3× to 1.6× too small, and matching
  needed offsets outside the game's range. The default offsets (0.5, 0, 1) are **fitted** to the reference, whose
  viewmodel settings are unknown; an overlay of the two lines up (knife and right hand almost exactly).
- **Vertigo as the default background**: `pipeline/build-maps.mjs` builds, from `de_vertigo_vanity.vpk`, the sun
  (`light_environment`: direction, colour, brightness 2), an ambient cube from its sky colour × intensity (from above) and
  sky ambient bounce (from below), read as irradiance, the vanity scene's baked cubemap (`env_combined_light_probe_volume`)
  for reflections, and the exposure (middle of the post volume's range); the background is the screenshot, copied to
  `backgrounds/de_vertigo.jpg`. The viewer shows a still image when a map has no video, loads `.exr` panoramas, and opens on
  Vertigo (app and embed; `map=studio` for the studio). The shader tool gained an `entities` kind (entity lumps as text).

Found, not changed:

- The glove compositor converts its tints from sRGB itself and writes linear albedo: colour space is right. The gloves
  looked lighter mostly from the studio lighting; on Vertigo they sit close to the reference.
- The seed: the right-hand material (`glove_specialist_right`, `seed_offset` 1) rolls with `g_nRandomSeedAlt`, set by game
  code. The viewer gives it seed + 1, the left hand the seed; renders of 268–270 per hand were compared with the reference
  and + 1 fits as well as any, but it isn't proven. The kit JSON lists the rolls twice: they're the two conditional roll
  sets (seed and alt seed), not a bug.
- The arms' skin: the Default T Agent (Phoenix) uses `bare_arm_133` (light); the reference's agent is Ricksaw
  (`bare_arm_135`, dark), the default since part B.
- The v2 glove path (`glove2.ts`) evaluates both stages' expressions into the same shared uniforms too; with combo 7 the
  vertex stage reads them, so its fragment and vertex values can't differ. To check with part D.

Left (A):

- The left hand's pose (wrist bent down, fingers) differs a little from the reference: the idle's first frame vs a later
  frame, and no forearm twist (part B).
- Lighting is matched by eye: the view direction on Vertigo is unknown (the eye looks 30° right of the sun's travel), the
  game's tone curve and colour grade (`de_vertigo_prefab.vpost`, a PostProcessing resource the tool can't decode yet) are
  not applied (ACES is), and the probes at the player's spot aren't read. Vertigo's grade is strongly desaturated (see the
  background); the hands are not graded with it.
- sRGB layer arrays and the composited maps are 8-bit linear (banding in dark tones): see part C.

Tools (outside git, `C:\cs2-data\tools`): `shot.mjs` (headless Chrome screenshot of the dev server over the DevTools
protocol, `EVAL`/`SAVE` to run code and save data URLs), `compose.mjs` (crops, side by side or as 50% overlays). The
reference URL: `/embed?skin=weapon_knife_karambit%7Cam_ruby_marbleized&view=fpv&loadout_gloves=specialist_gloves%7Cspecialist_kimono_diamonds_red&loadout_gloves_seed=269&loadout_gloves_float=0.15&ui=0&viewmodel_sway=0`.

### B: the hands and the knife (branch `phase-2b-hands`, PR #3)

Side by sides in `C:\cs2-data\reference\compare\b*.png` (`b2-SIDE-BY-SIDE.png`: the reference and today's default).

Fixed:

- **Pinched wrists.** The build wrote `twists: []`: the forearm twist bones stayed at bind while the hand turned. The
  constraints are in each model's key values (`m_modelInfo.m_keyValueText`, KV3 text, `BoneConstraintList`), bones named
  by hash (MurmurHash2 of the lower-case name, seed `0x31415926`; `pipeline/lib/kv3.mjs`). The glove and agent models
  have the same 8 arm `CTiltTwistConstraint`s: `arm_lower_*_TWIST` / `TWIST1` take 0.5 / 1 × the hand's roll,
  `arm_upper_*_TWIST` / `TWIST1` −1 / −0.5 × the upper arm's, each measured from its target's `m_qOffset` (now in the
  data; the viewer's hard-coded table is gone). Also there, not used: a `CPointConstraint` and two `CAimConstraint`s
  (scapulae; the viewer already aims those) and leg / head twists.
- **Default agent**: Lt. Commander Ricksaw | NSWC SEAL (see "How an agent is chosen"); the reference shows him.
- **The knife on its own skeleton**: clips carry the knife's track as a secondary animation on
  `animation/skeletons/weapons/knife_karambit.vnmskel` (`weapon`, `weapon_offset`, `econ`), now exported (`secondary`
  in the clip JSON, `weapon` in the viewer's pose and clips) with `weapon_skeletons.json` (the model's skeleton:
  `weapon`, `weapon_offset`, `ag1_hand_r`) and `weapon_binds.json`. The track's root sits at the hand's `wpn` bone; the
  model's bind has its root 0.5 in up, so the knife now sits 0.5 in lower than before. The track barely moves (even in the
  inspect): the knife's motion is the `wpn` bone's.
- **The knife's angle and the hands' size: the view.** The viewmodel graph (`viewmodel.vnmgraph`) only adds two
  TwoBoneIK nodes (each hand to `wpnHand_*`, the left one off on `WPN_DISABLE_LEFT_HAND_IK`), and in the Karambit's idle
  and inspect both hands already sit on their targets (< 0.002 in, < 0.2°): the arms are the clip, so the rest is the
  camera. `viewmodel_fov` is now read as Source reads FOVs, the horizontal angle on a 4:3 screen (68 → 53.6° vertical;
  part A read it on 16:9), and the defaults are refitted: FOV 59, offsets 1.25 / 0.25 / 1.25, the best overlap (IoU 0.42,
  was 0.13) of the reference's red pixels (glove red, Ruby blade) with the viewer's, by a coordinate search through the
  embed (`C:\cs2-data\tools\fit.mjs`). On 16:9 the best fit sat at the game's limits (FOV 68, forward 2) and scored 0.35.
  The Karambit's ring now shows and the blade is foreshortened as in the game; the left hand is smaller and flatter.
  The embed takes `viewmodel_fov` and `viewmodel_offset_x/y/z` (the game's ranges); the app's saved viewmodel moved to
  `viewmodel-v3`.

Found, not changed:

- **The reference's capture is unknown** (1280×676: possibly a crop of a bigger frame; viewmodel settings unknown), so the
  view is a fit, not the game's values. A full, uncropped screenshot with known `viewmodel_fov` / `viewmodel_offset_*`
  would settle it.
- `idle1_karambit` is the right idle: the graph picks idle1 or idle2 by `idle_variation`; idle2 turns the hand up
  further than the reference. The idle moves the hand under 2°. (Corrected in "Knife idle moves" below: idle1 is the
  breathing loop; idle2 is a move played now and then from it.)
- **The inspect** (`lookat01_karambit`, 4.87 s) plays through and returns to the idle (`b3-inspect-grid.png`): the hand
  turns palm out and the knife spins on the index finger. Not checked against the game: no inspect reference yet.
- **The leather and skin colour is the light, not the material.** In the same spots the leather-to-skin ratio matches
  the game (palm 0.32 vs 0.37); both are lighter and bluer in the viewer. Ricksaw's arm texture (`bare_arm_135`) averages
  sRGB (126, 92, 83); the viewer renders it about (197, 165, 147), the game about (165, 113, 74) under the reference map's
  warm light. Vertigo's light in the viewer is brighter and cooler (bluish sky ambient, fog-grey), with no colour grade.
  The reference was taken on another map, so Vertigo's light can't be matched against it. Needs: a reference on Vertigo
  (same combo, same agent), then the exposure and ambient from the map's probes, and the grade (`de_vertigo_prefab.vpost`).

Left (B):

- Colour and brightness on Vertigo (above).
- The inspect against a game video; the left hand's last differences (fingers a little more curled in the viewer).

### C: framing and smaller downloads (branch `phase-2c-size`)

Measured with `C:\cs2-data\tools\loadtime.mjs` (headless Chrome, cold cache, the production build on `vite preview`,
which now serves the asset folder too): the reference URL, the time the embed posts `cs3d:loaded`. Results and images
in `C:\cs2-data\reference\compare\c*`.

Before: one combo downloaded **82.4 MB** in 121 requests (44 of them `.webp` misses; the 112 MB counted every shader,
not what a combo loads): 4.0 s locally, 18.7 s at 50 Mbit/s, 72 s at 10 Mbit/s.

Done:

- **Framing**: defaults FOV 54, offsets 0.75 / −1 / 2 (were 59, 1.25 / 0.25 / 1.25): the hands about 1.15× bigger,
  both hands and the blade whole on 16:9; all in the game's ranges, so the embed can set them. Screens narrower than
  16:9 keep 16:9's horizontal angle (a phone held upright showed only the middle before). The app's saved viewmodel
  moved to `viewmodel-v4`. `C1-FRAMING-BEFORE-AFTER.png`.
- **WebP** (`pipeline/compress.mjs`, cwebp 1.6.0 from Google's release, in `C:\dev\tools`): albedos lossy (q 90),
  everything else near-lossless (packed channels: lossy WebP mixes them, PSNR 22–28 dB on normals); RGB under zero alpha
  kept (`-exact`); textures over 2048 halved (both compositors render at 2048: the 4096 glove AO was 21.9 MB). The
  viewer already loads `.webp` first. 82.4 → 44.2 MB; a render differs from PNG by 45 dB PSNR (noise floor 59 dB),
  not visible at 2× zoom (`c2-zoom-png-webp.png`).
- **sRGB storage**: packed layer families with sRGB layers and the composited glove albedo are `SRGB8_ALPHA8`
  (render 54 dB from before: only dark-tone precision changes; no banding was visible under Vertigo's light either way).
- **Agents in first person only**: agents' `glb` is `<model>.fp.glb` (only the `firstperson_*` meshes; Ricksaw 0.69 MB,
  was 3.33 MB), `body` stays the whole model for the agent view; the agents' body textures are built only with
  `"agentBodies": true` (the build went from 99 to 61 textures, 149 to 113 MB of PNG on disk).
- **Shaders**: each combo's info is the first line of its shader, not one table of all 1144 (`customweapon.json`
  1.57 MB → 44 KB, `customglove.json` 92 → 59 KB).
- **Background**: WebP in widths 960 to 3840 (37 to 327 KB; the JPEG is 960 KB), listed in the scene; the viewer loads
  the smallest that covers its canvas at the screen's pixel ratio (1280×720 at 1×: the 1280 one, 59 KB). The `.mp4`
  probe is skipped for maps with a still.
- **Environment**: the EXR rewritten as half-float RGB, ZIP (`pipeline/lib/exr.mjs`): 5.85 → 1.36 MB, 0.05% error.

After: **34.6 MB** in 81 requests (−58%): 4.0 s locally (unchanged: the rest is shader compiles and compositing on the
GPU, about 2.3 s after the last byte), **9.8 s at 50 Mbit/s** (was 18.7), **32 s at 10 Mbit/s** (was 72).

| One combo (cold cache) | Before | After |
| --- | --- | --- |
| Knife: Karambit model and textures | 9.2 MB | 4.7 MB |
| Finish: Doppler (Ruby), with the weapon-wide grunge and wear (5.6 + 2.5 MB, shared by every weapon finish) | 18.1 MB | 9.4 MB |
| Gloves: Specialist model and textures | 28.2 MB | 9.5 MB |
| Glove finish: Crimson Kimono | 8.5 MB | 5.2 MB |
| Agent arms: Ricksaw | 9.5 MB | 3.7 MB |
| Shaders | 1.7 MB | 0.15 MB |
| Background | 0.96 MB | 0.06 MB |
| Environment (reflections) | 5.9 MB | 1.4 MB |
| App code | 0.44 MB | 0.44 MB |

Left (C):

- The biggest files now: the weapon grunge (5.6 MB), the glove AO (5.0 MB, 2048) and normal (3.3 MB), the paint wear
  (2.5 MB), the arm normal (2.4 MB): data textures, near-lossless. cwebp skips near-lossless on some (the glove normal,
  the glove AO, `smoke2`: lossless size). Going further needs lossy data textures (checked per texture against renders)
  or GPU formats.
- A host's gzip saves about 2 MB more (the models and JSON: 3.6 → 1.5 MB); `.webp` and `.exr` are compressed already.
  For phase 3's hosting, with long cache lifetimes: the weapon grunge and wear, the gloves' textiles and the agent's
  arms are shared between combos.
- KTX2 / Basis (not done): smaller in GPU memory (phones), not in download; a phase 6 option. Meshopt compression of the
  models (the viewer has the decoder) would need gltfpack, a tool to approve.
- Four optional files still 404 per load (`firstperson/inspect/gloves_*.json`, `attack_index.json`, `agent_patches.json`).

### D: names, more finishes, the look (branch `phase-2d-names`)

Images in `C:\cs2-data\reference\compare\d*`.

Done:

- **Names.** The pipeline's names were right; the panel prefixed the item twice ("Specialist Gloves | Specialist
  Gloves | Crimson Kimono", cut off). The catalog's skin `name` is now the finish only, as the viewer reads it.
  Doppler and Gamma Doppler kits share one name in the game's text (no phase anywhere in `csgo_english.txt`); the
  build adds the market's phase from the kit name: "Doppler (Ruby)", "Doppler (Phase 2)", "Gamma Doppler (Emerald)".
  The agent field shows the default agent's name ("Lt. Commander Ricksaw | NSWC SEAL") instead of "Default CT Agent".
- **Newer (v2) gloves.** The 26 kits in `gloves/paints/volatile_02/` (22 in `items_game`, ids 1398–1440; all 72 older
  kits are classic). Their vcompmat names the paint as a loose resource-material variable
  (`items/assets/paintkits/volatile_02/<kit>.vmat`, a `csgo_customglove_preview` material) and starts every pass from
  `workshop/paintkits/templates/glove_compositor.vmat`; both are read, conditions with `m_bPassWhenTrue: false` are
  negated, and the 12 roll groups keep their conditions (`when`). Their compositor combo is 7 (3 without
  `F_TINT_ID`); its colour matrices call `TextureAverageColor`, the vtex Reflectivity, which `shader-dump` now reports
  per texture and the build writes as `texture_average.json` (only the v2 kits' textures). Combo 7 declared an array of
  arrays (GLSL ES 3.10); `convert-shaders.mjs` flattens them.
  - Rolls: the right hand (`seed_offset` 1) rolls each material offset and the pattern from `g_nRandomSeedAlt`, then
    burns 11 rolls (`consumable_random_numbers`) and rolls damage and grime. The "sync" groups test
    `instance_params.seed_offset`, which doesn't exist, so they never run (as in the game, presumably).
  - The flip: the vcompmat clears `g_bFlipFixup` on the hand whose material has the `left` attribute (Specialist: the
    right), now read from the model instead of assuming the left hand.
  - **Shared uniforms (from A):** combo 7's fragment shader declares none of the vertex stage's variables, so there was
    no clash for v2; combos 0 and 2 (classic) do (`g_vPatternTexCoordXform0/1`). The vertex stage now has its own
    uniforms (`vs_<name>`, `vsUniform`) in both paths. Crimson Kimono renders as before (59.4 dB against main: the
    noise floor).
  - Tested: **Specialist Gloves | Big Swell** (`glove_specialist_wave_blue`), seed 1, float 0.07, against the game's own
    item image (`panorama/images/econ/default_generated/specialist_gloves_glove_specialist_wave_blue_light_png`, the
    picture Steam shows; Steam's market rate-limited the page after three requests, so it was left alone):
    `d1-bigswell-solo.png`, `d1-bigswell-1.png`. The wave print, the cream "TORTUE" plates with gold bars, the blue suede
    fingertips and the dark knuckle panel match, at the same scale; the viewer's blues are a little more saturated.
    The icon's seed is unknown, so where the wave sits differs. Not checked against an in-game screenshot.
- **The 8 weapon combos at 17 textures** (gunsmith with case hardening, overlay, pearlescence, metalness and roughness
  textures, combos 4292–5741): `g_tPaintMetalness` and `g_tPaintRoughness` (both linear, one channel, same sampler and
  coordinates) share a 2-layer array (`packs` in the combo's info), packed at runtime like the glove families. All 1152
  weapon combos convert; the 8 compile and link with 16 samplers in Chrome. No built kit uses them yet. A combo without
  a shader still fails with "Composite combo N not exported".

- **The first frame sooner.** Measured with `C:\cs2-data\tools\firstframe.mjs` (`loadtime.mjs` plus a PNG screencast:
  "first visible" is the first frame where over 20% of the screen differs from the empty page), cold cache, production
  build on `vite preview`, the reference URL, no added latency (as in C). Results and frames in
  `C:\cs2-data\reference\compare\d4\`.
  - The background waited for the environment (the 1.3 MB EXR and its prefiltering): the first map's background now
    goes up as soon as it has loaded, without the veil. A thin progress bar (three.js' loading manager: files finished
    out of files started, never going back) shows along the bottom while the embed loads, with or without its UI.
  - The load ran in series (agent arms, glove shader, glove textures, glove model, knife textures, weapon shader, knife
    model). The arms, the gloves and the knife now load together, each model alongside its textures, the knife's
    composite alongside its finish, and the arm's skin textures with the gloves'.
  - Textures decode off the main thread (`ImageBitmapLoader`: no premultiplied alpha, no colour conversion, no flip) as
    they arrive, instead of on the main thread at the first frame; a knife's finish and its composite share each
    decode. Kimono renders as before (54 dB against main; the differences are under one level, over the models).
  - The four 404s are gone: `attack_index.json` and `agent_patches.json` are written empty, and the glove inspect clips
    are fetched only when `inspect_index.json` lists them.

  | Reference combo, cold cache | First visible, before | First visible, after | Loaded, before | Loaded, after |
  | --- | --- | --- | --- | --- |
  | Local (no throttling) | 0.8 s | 0.6 s | 4.6 s | 3.3 s |
  | 50 Mbit/s (home) | 1.1 s | 0.6 s | 11.8 s | 11.1 s |
  | 10 Mbit/s (slow mobile) | 4.0 s | 0.9 s | 35.1 s | 33.5 s |

  "Before" is this branch's build before these changes, measured on the same day with the same tool (part C's 9.8 s
  at 50 Mbit/s was another day; this machine measured 11.8 s today). Fully loaded is bound by the 34.6 MB: 28 s at
  10 Mbit/s for the bytes alone, and about 3 s after the last byte for decoding, shader compiles and compositing.
- **The look**: Combo Skin's green `#00DE12` (`oklch(0.781 0.263 142.8)`) as the primary colour and a `brand` palette
  around it (the components' violet accents), dark text on it, the violet-tinted darks made near neutral; Montserrat,
  the variable font as Google Fonts serves it (latin and latin-ext WOFF2, 109 KB), in `viewer/public/fonts/montserrat`
  with its licence. No package added; the Geist font package was removed.
- **Checks after the build**: `compress.mjs` (97 textures, 65.7 MB of WebP on disk). Big Swell from its WebPs against
  its PNGs: 46.1 dB (C: 45 dB for Kimono), no visible difference at 2× (`d6-zoom-png-webp.png`). A Big Swell combo
  downloads 33.1 MB.

Found, not changed:

- **A v2 glove combo takes about 11 s of GPU work locally** (Big Swell: loaded 12.3 s, network quiet after 1.0 s; the
  Kimono combo 3.4 s). Most likely the compile of combo 7's fragment shader (about 2,000 lines, with the tint-ID loops)
  under ANGLE. To look at: `KHR_parallel_shader_compile` (three's `compileAsync`), or splitting the output modes.
- **Steam's market** answered three requests from this machine with "too many requests"; the game's own item images
  (`panorama/images/econ/default_generated/`) are the same pictures and are in the copies.
- `build.mjs` re-extracts every texture on each run, so `compress.mjs` then re-encodes every one (it keeps a WebP only
  when it is newer than its PNG): fine for one combo (30 s), not for all of them.
- Doppler phases aren't in the game's text at all: "Doppler (Ruby)" is the market's name, built from the kit name.

Left (D):

- An in-game screenshot of a v2 glove (Big Swell, a known seed) to check its seed placement and colour.
- Building the glove inspect clips (`pedestal_gloves_*` are in the game) and the attack clips.

## Phase 3: parts

Phase 3 is coverage: every knife, glove and agent Combo Skin can show, built and checked, so the PC is only needed when
CS2 adds items. Two parts, one branch and pull request each: A builds and checks everything locally; B uploads it to
Cloudflare R2 and the viewer loads from there.

### A: build everything, locally (branch `phase-3a-coverage`)

Status: **done** (PR #7). Images and reports in `C:\cs2-data\reference\compare\p3\`.

- [x] Incremental build (below).
- [x] The build list from Combo Skin's catalog (below).
- [x] Full build and `compress.mjs`.
- [x] Automated check of every item and shader, contact sheets, coverage report (below).
- [x] Spot checks against the game's item images (below).
- [x] Hosting layout and totals in [`docs/asset-format.md`](asset-format.md#hosting-phase-3).
- [x] The v2 glove's slow first render: cause found, not fixed (below).

#### What to build: the catalog

`pipeline/items.json` pins the catalog (ByMykel/CSGO-API `public/api/en/skins.json` and `agents.json` at commit
`cbe5eec1854bf882bf1d79d8d5fd2aac7d80e5bc`); `node pipeline/fetch-catalog.mjs` fetches them once into
`C:\cs2-data\catalog\cbe5eec\` (outside git). `pipeline/lib/catalog.mjs` turns them into the build list: knives and gloves
by item definition index (`weapon.weapon_id`) and paint index (Doppler and Gamma Doppler phases have their own), agents
by item definition index (`def_index`), each resolved against `items_game`. Nothing is typed by hand; to follow the site,
change the pinned commit.

- Knives: 20 types, 576 finishes, of which 20 vanilla (no paint index: built as the `vanilla` finish, paint index 0, the
  model's own materials, the viewer's `bare` style; the viewer labels it "Vanilla").
- Gloves: 8 types, 94 finishes (72 classic, 22 newer).
- Agents: 63, every agent in the catalog. `items_game` has 141 `customplayer_*` items: the other 78 are all "Default T
  Agent" / "Default CT Agent" entries (map-based defaults on 16 models), which the site can't show; they're listed in the
  build report, not built.
- Every catalog entry resolves (no unknown item or paint index), and the game has no knife or glove finish with an item
  image (`panorama/images/econ/default_generated/<item>_<kit>_light_png`) that the catalog lacks: the two agree.
- Each knife's first-person clips are found from its model's folder (`weapons/models/knife/knife_m9/…` →
  `animation/anims/viewmodel/knife/knife_m9/idle1_m9`, `lookat01_m9`), so every knife has its idle and inspect.

#### Incremental build

- `shader-dump index` lists pak01 with each file's CRC32 (from the VPK's directory, 0.5 s for 137,844 files). The build
  reads it every run (`work/pak01_index.txt`, rewritten only when the copy changed).
- Every extraction job is cached in `work/cache/extract.json` under a key of the job, the source file's CRC32 (with the
  model's folder for models, the skeletons for clips) and a hash of the tool's binaries; a job whose key is unchanged and
  whose output exists isn't run. Every JSON and GLB is written only when its bytes change.
- `compress.mjs` keeps `work/compress/manifest.json` (each PNG's size, date, SHA-1, mode): a PNG with the same content is
  never re-encoded, even when extracted again.
- **How to tell what changed** after a CS2 update (recopy the VPKs first, see `C:\cs2-data\VERSION.md`), from
  `C:\cs2-data\extracted\work\`: `changes.json` (written by the last build that changed anything) has `source` (pak01
  files added, changed, removed by CRC since the previous build), `redone` (the files decoded again, and why: new,
  source changed, output missing) and `rewritten` (viewer files whose bytes changed); `compress/encoded.json` the
  textures the last compress re-encoded; `build-report.json` what was built, what failed and the catalog comparison.

| Run | build.mjs | compress.mjs |
| --- | --- | --- |
| Full (empty cache) | about 3 min (2 min 33 s for 1,149 files, after a subset build had decoded 325 in 27 s) | 3 min 47 s (856 textures, 1,344 MB PNG → 639 MB WebP) |
| Nothing changed | 3.5 s, nothing decoded or written | 0.2 s, nothing encoded or written |

A full build is about 7 minutes; the checks below take another 25.

#### Checks

`node pipeline\check.mjs` (the production build on `vite preview`, port 5321) loads every item in the embed in headless
Chrome on a transparent background and takes the embed's own screenshot (`cs3d:screenshot`). A finish passes when the
embed posts `cs3d:loaded`, nothing logs an error, exception or shader error, no asset request fails, and the render
isn't missing, black, white or flat. Knife and glove finishes are seen in the orbit view (seed 1, float 0.05); each knife
in first person (its idle, Specialist Gloves | Crimson Kimono); each agent's arms in first person (its own gloves, a
vanilla Karambit). `--shaders` compiles and links every compositing shader as the viewer would.

| Kind | Catalog | Built | Passed | Problems | Average load (warm cache) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Knife finishes (20 knives) | 576 | 576 | 576 | 0 | 1.0 s |
| Glove finishes (8 gloves) | 94 | 94 | 94 | 0 | 1.1 s |
| Agents (first-person arms) | 63 | 63 | 63 | 0 | 1.1 s |
| Knives in first person | 20 | 20 | 20 | 0 | 1.6 s |
| Compositing shaders | | 1,158 | 1,158 | 0 | |

Contact sheets (one per item type, PNG and HTML; `index.html` lists them) and `coverage.md` (built, failed and why, the
catalog against the game files) are in `C:\cs2-data\reference\compare\p3\`. Looked through: every knife sits in the
right hand in its own idle (Karambit and Talon reverse grip, the Shadow Daggers one per hand); each agent shows its own
sleeves and skin. Found and fixed on the way: the weapon composite fetched `texture_channels.json`, which no build
writes (a 404 on every knife), only to ignore it. The first shader run lost its WebGL context after an 8.8 s cold
compile and every later shader failed with an empty log; the check now takes a new context, and all 1,158 pass.

#### Spot checks against the game's item images

The game's own item images (`panorama/images/econ/default_generated/<item>_<kit>_light_png`, the pictures Steam shows,
and `econ/characters/<agent>_png`) come from the copies, so Steam wasn't needed. Side by sides are in
`C:\cs2-data\reference\compare\p3\spot\` (`spot-knives.png`, `spot-gloves.png`, `spot-agents.png`; the game on the left,
the viewer on the right, knives tilted and seen from the back as in the game's).

- **Knives**, one finish each, picked to cover many paint styles (Fade, Marble Fade, Tiger Tooth, Oiled, Urban Masked,
  Crimson Web, Ruby, Emerald, Doppler Phase 1 and 2 and the Talon's own Phase 1, Black Pearl, Scorched, Forest DDPAT,
  Night, Blued Steel, Forced, Ultraviolet, Boreal Forest, Safari Mesh): every one has the right pattern, colours and
  painted parts on the right model. What differs is light: the game's pictures use a bright, reflective rig, so the
  viewer's studio renders are darker and less saturated, metals most (Scorched on the Karambit is mostly dark where the
  game shows bright steel; Blued Steel and Forced are duller; Tiger Tooth is brownish orange against bright yellow).
  Where Oiled's pattern sits differs (the picture's seed is unknown). Cause and fix: see "Look pass" below.
- **Gloves**, one finish per type: all 8 have the right print on the right panels at the right scale (the hand wraps'
  camo, the motorcycle's stripe, the brocade crane, the Specialist "TORTUE" plates, the beadwork, the three studded
  gloves' emblems). Differs: **Sport Gloves | Beadwork** (a newer glove): the game's finger panels are pearlescent
  lilac, the viewer's dull grey-beige; likely the final glove material (cloth sheen or an iridescent layer) rather than
  the composite. To look at. Metals (studs, the Hydra's emblem) are duller, as with the knives. (Look pass: the
  pattern is there, on the palm side; the light was the cause.)
- **Agents** (Ricksaw, Bloody Darryl The Strapped, B Squadron Officer, a Leet and a Guerrilla agent, the Diver): the
  game's pictures are third-person portraits, so only the sleeves can be compared. The SAS camo, Ricksaw's and the
  Guerrilla's bare forearms and Darryl's watch match; the Diver's wetsuit sleeve is near black in the viewer against
  blue grey in the picture (the light, or the material: to look at; see "Look pass").

#### The v2 glove's slow first render

Measured with `C:\cs2-data\tools\glprof.mjs` (wraps WebGL's blocking calls in the page; a fresh Chrome profile, so no
cached programs): Big Swell loads in 12.3 s, Kimono in 3.2 s. **7.9 s of the difference is one call: linking the glove
compositor's combo 7 program** (a 92 KB fragment shader; Kimono's combo 0 is 37 KB and links in 0.3 s). The other
programs (the hands' and the knife's materials) take about twice as long in the Big Swell load, sharing the GPU process
with it. Alone and cold, combo 7 compiles in 4.5 s (`compiletime.mjs`): Direct3D's shader compiler under ANGLE (Chrome
and Edge on Windows). Chrome keeps compiled programs on disk, so a visitor pays it once.

Tried, no help: rewriting the decompiled `for (;;) { if (!(i < n)) break; … }` loops (the tint-ID sampling) as
canonical counted loops (4.5 s either way). With the output mode fixed as a constant, the albedo program alone still
takes 3.4 s and the normal one 1.3 s. Not simple, so nothing changed. Options, roughly by effort:

1. Compile combo 7 first and in the background: three.js' `compileAsync` (`KHR_parallel_shader_compile`), started as
   soon as the glove's kit is known, before its textures; the main thread stays free and the other programs compile
   alongside. Saves part of the contention (a few seconds), not the 4.5 s.
2. Specialise combo 7 per kit: a finish's feature flags and tint-ID settings are constants; turning the uniforms it
   doesn't vary into constants lets the compiler drop dead branches (each kit becomes its own program, so the disk
   cache helps less).
3. Find the expensive part by halving the shader (compile time against removed sections) and restructure that part.
4. Bake the newer gloves' composites at build time (four 2048 maps per finish and seed), at a cost in size and in the
   live seed.

Also seen: a cold 8.8 s compile (combo 5) lost the WebGL context in the shader check. If a visitor's GPU resets during a
long compile the viewer would have to recover from `webglcontextlost`; worth a test on a slow machine.

#### Where it stopped

Part A is complete (merged). Part B followed.

### B: hosting on Cloudflare R2 (branch `phase-3b-upload`)

Status: **done** (PR #8). Measurements in `C:\cs2-data\reference\compare\p3b\`.

- [x] rclone v1.75.2 in `C:\dev\tools` (checked against rclone.org's `SHA256SUMS` and its signature); the R2 token
  (Object Read & Write on `combo-skin-assets` only) and the rclone remote `combo-r2` made by hand, the config
  password-protected ([pipeline README: upload](../pipeline/README.md#upload)).
- [x] The publish step: `hosting.mjs` stages the bucket (`work\hosting\publish\`), the release's JSON rewritten to name
  game files by their `g/` keys; the release is a hash of the files as published (`3de0d6e58111`).
- [x] The viewer's hosted layout (`viewer/src/lib/asset-layout.ts`) and the pointer (below).
- [x] The upload (`pipeline\upload.mjs`): **2,402 files, 746,794,934 bytes** (the manifest's 2,401 and `release.json`),
  in 5 min; the bucket then held exactly the manifest (count, sizes, MD5s).
- [x] Headers, CORS, edge cache, cold loads from R2, every item checked from R2 (below).
- [x] The update command, and its run with nothing changed: nothing sent, 4 s.

#### How the viewer finds the release

A pointer, `https://assets.combo.skin/release.json` (`{"release":"3de0d6e58111"}`, `Cache-Control: public,
max-age=60`), read once when the viewer starts, rather than the release baked into the build: after a CS2 update the
upload alone moves every page to the new release within a minute, with no viewer deploy, and pages already open keep
theirs (old releases stay). It costs one small request before the catalog. A build can still pin one
(`VITE_ASSET_RELEASE=<release>`): for a viewer change that needs new data (deploy that viewer pinned, then upload, then
unpin), or for the screenshot worker, so a shot names the release it was taken with. The pointer is uploaded last, so it
never names a release whose files aren't all there. Details in [asset format: hosting](asset-format.md#hosting-phase-3).

Viewer changes: `VIEWER_DATA` and `GAME_ROOT` come from `asset-layout.ts` (a top-level await: every module that loads
assets waits for the release); the few places that matched model file names (the knife's own animation track, the
glove model's arm skeleton) compare game paths without the hash; the hard-coded `extracted/viewer/` paths go through
`VIEWER_DATA`; the map's sky loads its EXR first (it asked for a `.hdr` no build writes: a 404 on every load).

#### Checks

- **Bucket against the manifest**: 2,402 objects, 746,794,934 bytes, every key with the manifest's size and MD5
  (`upload.mjs` checks this after every upload).
- **Headers** (one file of each kind, `Origin: https://view.combo.skin`): all 200, `Content-Type` `image/webp`,
  `model/gltf-binary`, `image/x-exr`, `application/json`, `text/plain; charset=utf-8`; `Cache-Control: public,
  max-age=31536000, immutable` (`release.json`: `public, max-age=60`); `Access-Control-Allow-Origin` echoing the origin.
- **CORS**: `https://combo.skin`, `http://127.0.0.1:5321`, `http://localhost:5320` allowed; another origin gets no
  header; the preflight answers 204 with `GET, HEAD`. A missing key is a 404; TLS 1.1 is refused.
- **Edge cache** (`cf-cache-status`, each file fetched twice): `.webp` MISS then HIT (Cloudflare caches it by default);
  `.glb`, `.exr`, `.json`, `.glsl` and `release.json` DYNAMIC both times, not cached at the edge, at the time of the
  checks (2026-11-06): they need the cache rule for `assets.combo.skin` being added in the dashboard. Check again with
  two fetches of one file per kind; the second should say HIT (`release.json` HIT or EXPIRED). Until then those come
  from R2 on every request (still correct, a little slower; the browser caches them all the same).
- **Cold loads from R2** (the production build with `VITE_ASSET_BASE=https://assets.combo.skin` on `vite preview`,
  headless Chrome with a new profile and the cache disabled, `C:\cs2-data\tools\loadtime-r2.mjs`; the time the embed
  posts `cs3d:loaded`; no failed request, CORS error or console error in any):

  | Combo | Loaded | Network quiet | Downloaded | Requests |
  | --- | ---: | ---: | ---: | ---: |
  | Reference (Karambit \| Doppler (Ruby), Specialist \| Crimson Kimono, Ricksaw), first load after the upload (edge cold) | 5.4 s | 3.4 s | 33.8 MB | 70 |
  | Reference, edge warm (three runs) | 4.3–4.6 s | 1.8–1.9 s | 33.8 MB | 69 |
  | v2 glove (Specialist \| Big Swell, with the Ruby Karambit) | 18.5 s | 5.4 s | 32.2 MB | 75 |
  | Vanilla knife (Butterfly Knife, Specialist \| Crimson Kimono) | 4.1 s | 1.8 s | 32.6 MB | 64 |
  | Another agent (Bloody Darryl The Strapped, the agent's own gloves, the Ruby Karambit) | 2.8 s | 2.8 s | 27.5 MB | 49 |

  Part C measured the reference at 4.0 s from the local disk; from R2 on this connection the bytes are in within about
  2 s and the rest is the same shader compiles and compositing. The v2 glove is its slow compile (part A, above). The
  one request without a CORS header is the background, shown as a plain image, not a texture.
- **Every item from R2** (`node pipeline\check.mjs --out p3b --assets https://assets.combo.skin/`, the R2 build on
  `vite preview`): **all 753 pass** (576 knife finishes, 94 glove finishes, 20
  knives in first person, 63 agents; average warm loads 1.0, 1.9, 1.5 and 1.2 s), no failed request, CORS error or
  console error; the first-person sheet matches part A's. The local layout still passes too (`--out p3b-local`, the 20
  knives in first person and the Motorcycle Gloves, which have their own arm skeleton).

#### The update command

After a CS2 update: recopy the VPKs, then the build, `compress.mjs` and `hosting.mjs`, then
`node pipeline\upload.mjs --dry-run` and `node pipeline\upload.mjs` ([pipeline README: upload](../pipeline/README.md#upload)).
It lists the bucket (2 s), sends only the manifest's keys the bucket lacks (changed game files have a new hash, the new
release has a new folder), the pointer last, prints what it sent by folder and by header, and checks the bucket against
the manifest. Only `rclone copy` with `--immutable` (the pointer apart): nothing is deleted or replaced. Run with nothing
changed: `hosting.mjs` stages nothing, `upload.mjs` "to send: 0 files", "nothing to send: the bucket already has this
release", in 4 s. (Listing the bucket with dates took 3 minutes, a request per object: it lists without them.)

#### Left

- **Old releases and game files** stay in the bucket; nothing removes them yet. When there are a few releases: list the
  `g/` keys no kept release names and delete them with your approval (a separate step, not written).
- The agents' third-person bodies aren't hosted (63 models; the hosted viewer has no agent view). Host them if the agent
  view is wanted on the site.
- The weapon grunge and wear, the gloves' textiles and the agents' arms are shared between combos: a visitor's second
  combo with the same gloves or agent downloads only what differs (immutable caching).

#### Where it stopped

Part B is complete (merged). Phase 4 followed.

## Phase 4: the embed (branch `phase-4-embed`)

Status: **done** (PR #9). The contract is [embed.md](embed.md); checks and their data in
`C:\cs2-data\reference\compare\p4\` (tools: `C:\cs2-data\tools\embed-check.mjs`, `ff-handshake.mjs`).

- [x] Design agreed: `/combo` with items by index, the `cs3d:` protocol with ids, origins, headers, hosting on Pages.
- [x] The embed (`viewer/src/pages/combo-page.tsx`, `viewer/src/lib/embed/combo*.ts`, `origins.ts`, `webgl.ts`,
  `early-messages.ts`).
- [x] No WebGL2, context loss, the first frame.
- [x] `_headers` (CSP with frame-ancestors), sent by `vite preview` too.
- [x] The test host (`viewer/test/host/`), on 5322 (allowed) and 5323 (not).
- [x] Checks: message order, other origins, the handshake, context loss, memory over 20 switches, load times.
- [x] Docs: embed.md, architecture, this page, the API page.

#### What was built

- **`/combo`**: knife and gloves by item definition and paint index, an exact float and seed for each, the agent by its
  index (empty: Ricksaw), `view=fp|orbit`, `ui=0|1`. Checked against the catalog before anything loads: a missing or bad
  field, an unknown item, a finish that isn't built, a float outside the finish's range (more than 0.0001 out) each give
  `cs3d:error` with a code and a sentence, and no scene. The page is light (9 KB); three.js and the viewer are fetched
  only after the WebGL2 check (`combo-runner.ts`).
- **Messages**: `ready`, `progress`, `loaded`, `error`, `recovering`, `state`; commands `load`, `inspect`, `setView`,
  `getState` (and `loseContext` with `debug=1`), each with an `id` echoed by its events. Commands sent before the page
  has loaded are kept from the first module on (`early-messages.ts`): without that, the test host's command at the
  iframe's `load` event was lost.
- **Origins**: accepted from combo.skin, view.combo.skin, combo-skin.pages.dev, preview.combo-skin.pages.dev and
  local ports 5173, 4173, 5174, 5320, 5321, 5322, from the parent window only; posted only to the parent's origin
  (`ancestorOrigins`, else the referrer, else the first allowed message). The older `/embed` (the pipeline's checks)
  now follows the same list; it used to accept any origin and reply to `'*'`.
- **Headers**: `frame-ancestors 'self' https://combo.skin https://combo-skin.pages.dev
  https://preview.combo-skin.pages.dev http://localhost:* http://127.0.0.1:*` and a CSP for the rest
  (`'wasm-unsafe-eval'` was needed: three.js' meshopt decoder is WebAssembly), `nosniff`, referrer and permissions
  policies, immutable caching of `/assets/*`.
- **Context loss**: the view is thrown away (its context released with `forceContextLoss`), rebuilt on a new canvas and
  the combo loaded again; a second loss before it has loaded is reported (`context-lost`, retryable). `dispose()` now
  releases the context in the app too, so rebuilds don't pile contexts up (Chrome keeps about 16).
- **First frame**: `index.html` paints the page colour and an animated bar before any script; the map's background goes
  up as soon as the 3D code has loaded, next to the catalog's load.
- **A texture leak, fixed**: every switch of item left about 57 textures on the GPU (three.js' count grew from 72 to
  1,207 over 20 switches): the cleared models' materials and textures weren't freed, nor the composites' inputs (the
  weapon grunge and wear, paint textures) held in uniforms that three.js doesn't own, and the glove layers copied into
  texture arrays stayed uploaded. `lib/viewer/dispose.ts` frees a material with its textures (properties, uniforms, and
  uniforms added in `onBeforeCompile`, registered with `addedUniforms`); `packLayers` frees its layers. The app's
  viewer pages had the same leak.

#### Checks

All with the production build (`VITE_ASSET_BASE=https://assets.combo.skin`) on `vite preview` and the test host on
another origin; headless Chrome with a new profile.

- **Message order, every test combo** (`embed-check.mjs order`): by URL `ready progress… loaded` (reference 3.2 s,
  Big Swell 6.5 s, vanilla Butterfly 1.3 s, Darryl 1.3 s, warm cache), by message in the same iframe `progress…
  loaded` for each (0.6–1.4 s), `setView` orbit and back, `inspect`, `getState`, then six bad requests, each with the
  right code (`unknown-knife` for 9999, `bad-params` for a float of 0.5 on Ruby and for missing gloves,
  `unknown-agent` for 1, `unknown-gloves-finish` for a knife's paint index on gloves, `unknown-knife` for the gloves'
  index as the knife), and a good load after them. No CORS, CSP or console error and no failed request (the
  background still loads as a plain image without CORS, as in 3B).
- **Other origins** (`origin`): the host on 5323 frames the embed (allowed: local) and its URL combo draws, but its
  `cs3d:load`, `cs3d:loseContext` and `cs3d:getState` are ignored: no message back, no request for Big Swell's files,
  the context untouched.
- **Handshake** (`handshake`, `ff-handshake.mjs`): with `Referrer-Policy: no-referrer` and the combo sent by message,
  in Chrome and in Firefox 159 (headless, its own profile, over WebDriver BiDi): `→ load`, `← ready`, `progress`,
  `loaded`, no errors. Both browsers have `ancestorOrigins` and neither lets a script hide it, so the last fallback
  (the first message) was checked with a local build whose detection was turned off (not committed): `ready` came
  only after the host's message, then the combo loaded.
- **Context loss** (`lose`, with `WEBGL_lose_context`): lost while loading (after 15 files): `recovering`, then
  `progress… loaded`; lost after loading: rebuilt and loaded; lost twice in a row: `cs3d:error` `context-lost`
  (retryable), no live context left; the page's next `cs3d:load` loaded. One live context after each recovery.
- **Memory over 20 switches** in one iframe (`memory 20 nolose`; the four test combos in turn; after each, a forced
  garbage collection, then the JS heap, the GPU process's memory from Windows' `GPU Process Memory` counters, the live
  WebGL contexts and three.js' counts):

  | | Start (reference) | After 20 switches (reference) | Range over the 20 |
  | --- | ---: | ---: | ---: |
  | JS heap | 10.2 MB | 11.5 MB | 11.2–13.0 MB |
  | GPU process memory (shared; this PC's GPU reports no dedicated memory) | 2,107 MB | 2,401 MB | 1,801–2,585 MB, by combo, not rising |
  | Live WebGL contexts (made) | 1 (2, with the WebGL2 probe) | 1 (2) | 1 |
  | three.js textures / geometries / programs | 56 / 22 / 13 | 56 / 22 / 13 | the same four values per combo, every cycle |

  Before the leak fix the texture count went from 72 to 1,207. With a forced context loss every fourth switch
  (`memory 20`): one live context throughout (8 made). The reference's render after the 20 switches matches the first
  (`memory-start.png`, `memory-end.png`).
- **The pipeline's check** after the disposal changes, from R2: all 20 knives in first person, 94 glove finishes and 63 agents pass (`C:\cs2-data\reference\compare\p4-check\`).

#### Load times

The reference combo by URL in the test host's iframe, cold (a new profile, cache disabled), assets from R2
(`embed-check.mjs time`; "loaded" is `cs3d:loaded`'s `ms`, from the iframe's start; part C measured the same way,
without the iframe):

| Conditions | `cs3d:ready` (at the host) | First progress | Loaded | Downloaded |
| --- | ---: | ---: | ---: | ---: |
| This PC, no throttling (3 runs) | 0.18–0.26 s | 0.61–0.66 s | **2.9–3.0 s** | 33.8 MB, 63 requests |
| CPU 4× slower, no network limit (1 run) | 0.39 s | 0.93 s | 3.7 s | the same |
| **Weak device: CPU 4× slower and 10 Mbit/s** (2 runs) | 0.55–0.63 s | 1.4 s | **30.5 s** | the same |

Part C measured 4.0 s locally and 33.5 s at 10 Mbit/s, and 3B 4.3–4.6 s from R2: the iframe adds nothing measurable.
No errors in any run.

**Weak devices.** The throttled run is the network's: 33.8 MB at 10 Mbit/s is 27 s for the bytes alone, and Chrome's
CPU throttling doesn't slow the GPU, where the rest happens (shader compiles, the composites), so it says little about
a phone's GPU. A lighter mode for phones (not built) would need:

- Smaller textures: a second texture set at half size (1024; most are 2048 now), about a quarter of the bytes, chosen
  by the viewer from the screen size. The biggest files are data textures (the weapon grunge 5.6 MB, the glove AO and
  normal, the paint wear), so this is where most of the 33 MB is.
- Less GPU memory: GPU-compressed textures (KTX2 / Basis, phase 2C's note), composites at 1024 instead of 2048.
- Less to draw: pixel ratio 1, no antialiasing or bloom (the older embed's `quality=lite` does part of this), and the
  environment's reflections from a smaller EXR.
- The v2 gloves' compile (several seconds even here): specialise or precompute it (part A's options) before phones.
- A real phone to measure on: CPU throttling in Chrome is not one.


#### Hosting the viewer at view.combo.skin

Recommended: a **Cloudflare Pages project built from this repository** on every push to `main` (only reviewed, merged
code). The build needs nothing from the game: it never reads the asset folder (`public/assets` isn't copied), and the
assets come from R2. Steps, in the Cloudflare dashboard, by hand:

1. Workers & Pages → Create → Pages → Connect to Git. Install the Cloudflare GitHub app with access to **only this
   repository** (`shb327/cs2-combo-viewer`), not all repositories.
2. A project (for example `view-combo-skin`), production branch `main`, framework preset none, build command
   `npm ci && npm run build`, build output directory `dist`, root directory `viewer`.
3. Environment variables (production): `VITE_ASSET_BASE` = `https://assets.combo.skin`, `NODE_VERSION` = `24` (Vite 7
   needs 20.19 or later; this PC builds with Node 26). Nothing secret: the build reads no key.
4. Preview deployments off for other branches (Settings → Builds → branch control: production branch only); their
   `*.pages.dev` addresses aren't in the bucket's CORS, so they couldn't load assets anyway.
5. Custom domain `view.combo.skin` (Pages adds the DNS record in the combo.skin zone).
6. **Web Analytics off** for this project: its beacon would be blocked by the CSP; combo.skin counts 3D opens from
   `cs3d:loaded`.
7. After the first deploy:
   `https://view.combo.skin/combo?knife=507&knife_paint=415&knife_float=0.01&knife_seed=1&gloves=5034&gloves_paint=10033&gloves_float=0.15&gloves_seed=269`
   shows the reference combo, and the response has the `Content-Security-Policy` from `_headers`.

`_headers` is in the build's output (`dist/_headers`); Pages serves `index.html` for `/combo` (there's no
top-level `404.html`, so it runs as a single-page app). A missing file under `/assets/` is an uncached 404, from the
build's `assets/404.html`: before, it got `index.html` as a 200, which the edge could keep for a year when a script was
asked for while a deploy was spreading. The alternative, uploading with wrangler from a Mac, works the same but needs wrangler
installed and a deploy by hand after each merge.

#### Left

- A lighter mode for phones (see the estimate above): not built.
- The fallback for browsers without `ancestorOrigins` is checked only with a patched build: every browser tested has it.
- The Combo Skin side: the button, the iframe and the fallback to the screenshot (from [embed.md](embed.md)).

#### Where it stopped

Phase 4 is complete (merged). Phase 5 followed.

## Phase 5: the screenshot worker (branch `phase-5-worker`)

Status: **done, in review**. The worker is [`worker/`](../worker/README.md); the API's side is Combo Skin's spec 015
(`api/README.md`, "Screenshots"). Checks and PNGs in `C:\cs2-data\reference\compare\p5\` (`timings.json`).

- [x] Design agreed (2026-11-08): capture mode in `/combo`; Chrome over the DevTools protocol, no packages; the
  worker's own build pinned to a release on 127.0.0.1:5321; settings from the environment; once or polling; the Mac.
- [x] The embed: `capture=1`, `cs3d:captureReady`, `cs3d:capture` → `cs3d:captured`; seeds optional (default 0).
- [x] The worker: config, API client, loop, renderer, server, build; the PNG checks and text chunks.
- [x] Tests against a fake API that follows the contract (25), and the end-to-end run with Chrome and R2.
- [x] Docs: embed.md ("Capturing", seeds), worker/README.md (with the Mac), architecture, this page.
- [ ] The first run against the real API, on the Mac, after the merge (worker/README.md, "On the Mac"), and its timings.

#### What was built

- **Capture mode in `/combo`** (`capture=1`): the view fixed at 1920×1080 CSS pixels at pixel ratio 1 (no adaptive
  resolution), `ui=0`, the sway off and the pose held at the idle's time 0 (`SkinViewer.setStillTime`), the map's
  background fetched with CORS (`readableBackground`; only in this mode, so the site's pages are unchanged).
  `cs3d:captureReady` comes after `loaded`, once every file is in, the background is decoded, and two frames are drawn
  with that true. `cs3d:capture` composes the background (`object-fit: cover`, as CSS draws it) and the WebGL frame,
  drawn and read in the same task (`SkinViewer.captureCanvas`), and answers `cs3d:captured` with the PNG and
  `coverage`, the share of the frame the 3D view drew (0 would be a cleared frame; about 0.2 here).
- **Not framed**: an embed without a parent used to post nothing; it now dispatches its messages on its own window as
  `cs3d` DOM events (`origins.ts`). The worker injects a listener before the page's scripts and passes them out through
  a DevTools binding. The reply is `cs3d:captured`, not `cs3d:capture`, so it can't be read back as the command.
- **Seeds optional**: `knife_seed` and `gloves_seed` may be left out, drawn as 0 (`DEFAULT_SEED` in `combo.ts`). The
  API sends a null seed for a combo without seed conditions, and the site's View in 3D will send the same, so the
  screenshot and the 3D view agree.
- **The worker** (plain Node, no packages; Node 24): `src/config.mjs` (the environment; the token kept out of the
  config's fields), `api.mjs` (the worker routes; no `Origin` header; redirects refused, so the token can't follow
  one), `worker.mjs` (claim → render → check → upload; the failure table in its README), `renderer.mjs` and
  `chrome.mjs` (one Chrome, one page, the DevTools protocol over Node's `WebSocket`), `server.mjs` (the build with
  `_headers`' headers; port 5321 or a clear stop), `png.mjs` (chunks, `tEXt`, decode, blank check), `build.mjs` (the
  pinned build and `worker-build.json`: release, asset host, commit).
- **Choices made on the way**: a frame that is blank, transparent, the wrong size, or whose `coverage` is under 1% is
  never sent (`render_failed`); a timeout or a crash starts the next job in a fresh page; `assets-unavailable` and
  `context-lost` get one more try in a fresh page; `--once` gives up on an API that doesn't answer after three tries
  (polling keeps waiting for it).

#### Checks

On this PC (Intel UHD Graphics, Chrome with ANGLE on Direct3D 11), the build pinned to `3de0d6e58111`, assets from R2:

- **Tests** (`npm test`, 25): the PNG code; the settings (the token's form, https unless local, the timeout's range;
  the token never in the config's fields, an error or a log line); the job's mapping (null seeds and a vanilla knife's
  float left out); the client against the fake API (401, 403 with `Origin`, no `Origin` sent, claim and 204, the
  upload's 413 / 415 / 422s, a PNG with the text chunks stored as sent, 409 `claim_expired` / `inputs_changed`, 404
  `job_not_found`, fail and release with their reasons); the loop (a blank or transparent frame never sent; lost jobs
  logged without a report; a 415 reported as `render_failed` with the code; a stop releases the claim; no GPU releases
  it as `gpu_unavailable` and stops; a revoked token stops with exit 2; an API that is down ends `--once`; polling
  picks up a combo that becomes due); the server (port in use, headers, paths kept inside the build).
- **End to end** (`npm run e2e`): every capture is 1920×1080, not blank, and **identical to Chrome's own screenshot of
  the page** (mean difference 0.000); warm shots are identical to the cold one. Then `node src/main.mjs --once` against
  the fake API: exit 0, five stored, each with its text chunks and identical to the captures, the token nowhere in the
  output. The combo without seeds equals the reference drawn with both seeds 0 (and differs from seeds 1 / 269 in 2.6%
  of its pixels, so the check means something).
- **Port 5321 taken**: the worker stops with exit 3 and a message naming the port. No Chrome was left running after any
  run.

#### Timings

Per combo, from `cs3d:load` to the PNG in the worker. Cold: a new browser with a new profile (no HTTP or shader cache).
Warm: the same browser, after another combo, three shots. The browser starts in 0.5 s.

| Combo | Cold | Warm | In the worker's queue run (one fresh browser, in this order) |
| --- | ---: | ---: | ---: |
| Reference (Ruby Karambit, Crimson Kimono, Ricksaw) | 4.6–5.5 s | 2.8–2.9 s | 5.0 s (first) |
| Big Swell (v2 glove) | 13.5–13.8 s | 3.5–4.1 s | 15.3 s |
| Vanilla Butterfly Knife | 4.1 s | 2.5–3.1 s | 3.8 s |
| Bloody Darryl The Strapped | 4.7–4.9 s | 2.8–2.9 s | 3.7 s |
| Reference without seeds | | | 3.0 s |

The queue run of five took 32 s, browser start included. A warm shot is slower than phase 4's 0.6–1.4 s switch
because it also waits for the still frames and encodes and moves a 2.4 MB PNG; the split isn't measured. Big Swell's
cold shot is its shader compile (phase 3A); the profile keeps the compiled program, so it's paid once per machine and
release.

#### Where to run it

The Mac (agreed): the API is there (no token on the network, nothing exposed), and Apple's GPU draws through Metal,
where the v2 glove's compile may be shorter than Direct3D's here. Its timings come from the first run there. A server
without a GPU would draw with SwiftShader: much slower, and not tested.

#### Where it stopped

Built, tested here, in review. Next: merge, then the first run on the Mac against the real API (worker/README.md, "On
the Mac"), and its timings in this section.

## Look pass (branch `look-pass`)

The known differences from the game (phase 3A's spot checks), each traced to its cause. Images in
`C:\cs2-data\reference\compare\look\` (`SHEET-knives-before-after.png`, `SHEET-gloves-before-after.png`,
`SHEET-beadwork.png`, `exp-diver.png`, `REFERENCE-side-by-side.png`); tools in `C:\cs2-data\tools` (`lumstats.mjs`,
`look-sheet.mjs`, `render-eval.mjs`, `combo-capture.mjs`).

**The references.** The site's finish pictures (Steam's image CDN, the `image` URLs in the pinned `skins.json`) are the
game's own item images: Karambit | Scorched and Sport Gloves | Violet Beadwork fetched from the CDN (two requests, 10 s
apart) are identical in every statistic to `panorama/images/econ/default_generated/…_light_png` from the copies. So the
copies are the reference and Steam's item pages weren't needed. The rig the game renders those images with isn't in the
copies.

**Where each view gets its light.** Combo screenshots and `/combo` draw first person on Vertigo: the map's sun, its
ambient cube and its reflections at full strength (phase 2A). The **studio** (`map=studio`, a transparent background:
the pipeline's contact sheets and spot checks; also phones, which get no map) has the key and rim lights and three's
room environment. Every difference below was seen in the studio.

- **Metals dark in the studio (fixed).** The studio set `environmentIntensity` to the ambient (0.45), which scales the
  environment's reflections as well as its fill. Metals are almost all reflection, so they got under half of it:
  Scorched (whose paint is metallic: metalness 1, 1, 0.75, 1, tan and grey tints) came out brown, Tiger Tooth orange
  brown, Stained (`aq_forced`; phase 3A called it Forced) grey. Fitted against all 28 spot-check images (mean
  luminance, saturation and the share of highlights; `lumstats.mjs`) over six settings: the studio now reflects at 1.5
  and fills at 1.0 (at the default ambient, which scales both: `STUDIO_ENVIRONMENT` in `viewer-options.ts`), the fill
  held down with the same patch the game-lit views use (`FixedInspect.setOpenEnvDiffuse`). Mean brightness error
  against the game's images 42 → 15 levels (metals 58 → 18), saturation error halved; overall level 83 → 129 (the
  game's: 125). Left: chrome-like finishes are still duller than the game's (Stained 155 against 212), and the Doppler
  family a little brighter than the game's (Ruby 125 against 81): one environment can't match the game's rig, which
  has sharper, brighter highlights over a darker surround.
- **Sport Gloves | Beadwork's pearlescent lilac (not a bug; fixed with the light).** The lilac is the paint's pattern
  (`graphic_blorb_purple`, pink and blue swirls) on the **palm side** of the fingers (`g_bId8Pattern`). The composited
  albedo has it, at the game's colours; phase 3A's spot check compared the backs of the hands with an image whose right
  glove shows its palm. With the studio fix the palm-side fingers read light and lilac as in the game.
- **The Diver's sleeve near black (most likely right; needs an in-game shot).** In first person the camera sees the
  wetsuit texture's dark grey panel (about 64, 64, 64; the blue panel is on the underside) times the material's
  blue-grey `g_vColorTint`: dark grey by design. The game's portrait shows the third-person body's wetsuit, another
  material. UVs aren't mirrored (glove text reads right). On Vertigo it renders dark blue-grey; in the old studio near
  black. To confirm: an in-game first-person screenshot of Cmdr. Davida 'Goggles' Fernandez | SEAL Frogman.

**Combos unchanged.** The four test combos captured through `/combo?capture=1` (the reference, Karambit | Scorched in
Violet Beadwork, Karambit | Tiger Tooth in Crimson Kimono, the reference with the Diver) are pixel-identical before
and after (mean difference 0, max 0): the change is in the studio only, so Combo Skin's screenshots don't need
redrawing and `RENDER_REVISION` stays.

Also in this branch: `X-Robots-Tag: noindex` for the `*.pages.dev` address (a host rule in `viewer/public/_headers`).

#### Where it stopped

Done, in review. The full check after the change (`node pipeline\check.mjs --out look-check`, local assets, then
`--shaders`): **all 753 pass** (576 knife finishes, 94 glove finishes, 20 knives in first person, 63 agents; average
warm loads 0.9, 0.9, 1.6 and 1.1 s) and all 1,158 compositing shaders compile and link; sheets in
`C:\cs2-data\reference\compare\look-check\`, now in the brighter studio. Looked through: the 28 spot items side by side
with the game, and the Karambit, Specialist, Sport and Hydra sheets; no other finish looked clearly wrong. No asset
changed (viewer code only), so nothing to upload.

Next: an in-game first-person screenshot of the Diver (above) to settle the sleeve; optionally one of a bare-metal
knife in first person on Vertigo (for example Karambit | Scorched) to check metals in the combo view, which this pass
didn't change.

## Glove looks (branch `fix-glove-looks`)

Four gloves drawn wrong next to skincraft.gg's first-person views (which match the game), checked on Vertigo and in
the studio so the light isn't the difference. Four causes, none shared; viewer code only, no asset changed.

- **Hydra Gloves | Case Hardened too blue, Specialist Gloves | Marble Fade red and orange (fixed).** These classic
  kits take their colour straight from the pattern texture (`g_nPatternMode` 2; also Specialist Gloves | Fade). The
  glove combos convert that colour from sRGB themselves (`SrgbGammaToLinear` on the sample), but the viewer also read
  the texture as sRGB (the shader table's flag): converted twice, so pale blue and gold (`oiled.psd`) came out deep
  blue and dark orange, Marble Fade's pink and gold red and orange. Mode 2 and 3 patterns are now read as stored; the
  palette-mask modes (0, 1) are unchanged. The knives were right: the weapon path already reads the pattern by style.
- **Marble Fade's colours on the wrong panels (fixed).** Classic gloves rolled the pattern offset in [0, 1) and only
  honoured a fixed rotation; the kits' own bounds were ignored. Marble Fade fixes the pattern's x at 0.65 (its colours
  run in vertical bands, so x picks each panel's colour). The rolls now take each kit's bounds in its order
  (`classicGloveRolls`): 19 classic finishes place differently, among them Fade (45° to 135°), Tiger Strike, Snow
  Leopard, Queen Jaguar, Convoy, Imperial Plaid, Constrictor, the Moto prints (POW!, Boom!, Cool Mint, Smoke Out,
  Polygon, Transport, Finish Line, Blood Pressure), Omega, CAUTION! and Scarlet Shamagh (rotation fixed at the kit's 0).
  Checked on Driver Gloves | Imperial Plaid 630 against the game's look with the same knife and pose: swept over the
  whole offset range, each hand matched best near the rolled offset (left hand: the seed's stream, right hand: the
  seed + 1's, both in the kit's bounds); rolled in [0, 1), the left hand was a half block off.
- **Driver Gloves | Hand Sweaters like plastic (partly fixed; replaced later, branch `fix-glove-cloth`).** Not the
  metalness (0): the material put three.js's full specular on top of the cloth sheen. Cloth (the compositor's cloth
  output) kept a quarter of the specular (`CLOTH_SPECULAR`, fitted to the sweater and to Specialist Gloves' suede palm,
  which went darker than the game's with none). This touched every glove with fabric, slightly (81 of 94 finishes; the
  print and placement unchanged). The roughness was misread here: the knit on the back of the hand reads about 0.46
  (the pattern layer's own 0.431), not 0.8, so the quarter left a plastic shine. See "Glove cloth" below.
- **Driver Gloves | Plum Quill dusty mauve instead of violet (fixed).** The newer gloves' tint ids are
  `g_vIdNColor = SrgbGammaToLinear(the paint's value)`: the colour in rgb, how strongly it covers the leather in alpha.
  The expression evaluator converted the alpha too (Plum Quill's 0.72 to 0.47), so the violet tint lay too thin over
  the leather. The sRGB conversions now keep a float4's alpha. Six of the 22 newer finishes change, a little (most:
  Pillow Punchers, Violet Beadwork, Wave Chaser, Plum Quill); knives can't (their colours are rgb only). What remains
  against skincraft (the ostrich panel a little greyer) shows on their Doppler knife too: their light, not the glove.

- **The newer gloves worn too much (fixed later, branch `fix-glove-wear`).** Their `g_fWearProgress` is the game's
  expression `SrgbLinearToGamma(g_fWearProgress)`, but the viewer passed the float already raised to 1/2.2 (from
  before the gloves ran on the game's compositor), so it was encoded twice: float 0.06 reached the shader as 0.56
  instead of 0.27, and gloves near factory new looked scuffed and grimy (Plum Quill, Hand Sweaters). The float now goes
  in as it is; through the expression it gives the values skinshotter's composites show (0.15, 0.37, 0.6 → 0.42, 0.64,
  0.79). All 22 newer finishes change (light ones lighter, dark ones darker: less grime and bleaching). Classic gloves
  set their wear past the expression (the kit's exponent only); whether the game encodes theirs too is not checked.

**Checks.** All 94 glove finishes captured through `/combo?capture=1` before and after: the 11 without fabric, a
changed placement or a tint id's cover are unchanged (under 0.05% of the frame differs; Vice, Nocts, Big Swell,
Sunburst, Charred and others), and knives alone are pixel-identical (Karambit | Doppler (Ruby), M9 Bayonet | Case Hardened). Combo Skin's screenshots of the changed gloves need redrawing.

## Knife and arm relief (branch `fix-knife-normals`)

The knives' own normal maps and the arms' (and the agents') had their relief mirrored top to bottom: Paracord Knife's
cord lit from below, the arms' pores raised. Viewer code only, no asset changed.

- **Cause.** The export writes the game's normal textures as RGB normals with green pointing up the image. three.js
  reads a normal map's green along the bitangent `cross(N, T) · w`, which on every exported model points down the image
  (checked on all 20 knives, the gloves, the first-person arms and an agent: all but a handful of triangles). The knife
  finishes, the models' plain material (arms, agents, unfinished parts) and the charms handed three.js those textures as
  they are. They now read them with green negated (`gameNormalScale`, `lib/materials/normal-map.ts`). The gloves keep
  the default scale: their resolve already writes the map for three.js's frame.
- **Checks.** Knives alone (`view=orbit`): the six with their own normal maps (Paracord, Classic, Flip, Nomad, Huntsman,
  Ursus) change, up to 0.5% of the frame by more than 8 levels; those on the flat default (Karambit, M9 Bayonet) change
  by a level or two (128 is not exactly zero). All 94 glove combos change, on the arms only (and the knife by a level or
  two): no change on the gloves in the changed-pixel masks. Charms and pins aren't in the published release, so their models weren't
  checked; they come from the same export. The worker's `RENDER_REVISION` is 5.

## Glove relief (branch `fix-glove-relief`)

Driver Gloves | Plum Quill's quills were drawn as pits instead of raised dots (in the game each is lit on top, with a
small shadow below), on Vertigo and in the studio alike: not the light. Viewer code only, no asset changed.

- **The compositor read RGB normals as hemi-octahedral (fixed).** The export writes the game's normal textures as
  plain RGB normals (VRF decodes them: x, y, z, green pointing up the image; the glove, textile and knife normals are
  unit length with blue near 1, and curl-free only with green up). The glove compositor decodes each of its normal
  inputs as the game stores them, hemi-octahedral: `x + y - 1` and `x - y` from r and g (the glove model's normal, the
  classic gloves' detail and damage normals) or from a and g (the newer gloves' surface and substrate normals). An RGB
  normal read so comes out mirrored across a diagonal and flattened: a dot's upper side faced down and to the right, so
  a light from above lit its lower side. Every normal sample in the compositor is now re-encoded to that layout as it
  is read (`gloveNormalInputs`, `lib/materials/glove-look.ts`), so its blends and decodes see what they do in the game.
- **Not the direction of the final map.** The compositor's y points up the image (its emboss builds its position from
  `1 - v`), and three.js reads the map's green along the bitangent `cross(N, T) · w`, which on the glove, knife and arm
  models points down the image (on all but a handful of their triangles): the resolve's y negation was right and stays.
- **Not precision**: the composites are half-float targets, and the resolve's decode is exact.

**Checks.** All 94 glove finishes captured through `/combo?capture=1` before and after (Karambit | Doppler (Ruby),
seed 1, float 0.15 or the kit's nearest): all 94 change, the gloves alone (9 to 13% of the frame; the knife, arms and background stay pixel-identical),
since every glove reads its model's own normal through the compositor; no glove has no relief. Knives alone
(`view=orbit`: Karambit | Doppler (Ruby), M9 Bayonet | Case Hardened, vanilla Flip and Classic, the last two with their
own normal maps) are byte-identical, as is a second capture of the same build. Combo Skin's screenshots of every glove
need redrawing: the worker's `RENDER_REVISION` is 4.

Found, not changed:

- **The knives' own normal maps and the agents' arms read upside down.** The knife path and the arms' plain material
  give three.js the model's normal texture as it is (no `normalScale`), but those textures have green up the image too
  and the models' bitangent points down it, so their relief is mirrored top to bottom: the six knives with their own
  normal maps (Paracord, Classic, Flip, Nomad, Huntsman, Ursus; the others use a flat default) and the arms (checked on
  Ricksaw's arm and default gloves). The stickers' code already negates y for this reason. Fixed on its own branch (Knife and arm relief, above).
- **The newer gloves' roughness.** In the game their surface and substrate normals also carry two roughness values (r
  and b, which the compositor reads as roughness); the compositor took the export's normal x and z there. Fixed on its
  own branch (Glove roughness, below).

## Glove roughness (branch `fix-glove-roughness`)

The newer gloves' (`gloves/paints/volatile_02/`) leather, silk, suede and plastic read the wrong roughness, and their
textile normals leaned. Viewer code only, no asset changed.

- **What the game stores.** The compositor (combo 7, and 3) decodes each surface and substrate normal from a and g
  (`(w + y) - 1.00392`, `w - y`) and takes r and b (`.xz`) as two roughness values, which it writes to its normal
  output's z and alpha (the material's roughness; the second is the anisotropic one). The textures' own averages (vtex
  Reflectivity, `texture_average.json`) agree: g and a at 0.50 on all 44 textile normals, r and b from 0.23 (brass,
  glossy plastic) to 0.9 and more (suede, ponte); copies of one textile differ only in r and b.
- **What the export holds.** VRF 20.1 marks these textures (`Mip HemiOctAnisoRoughness`) with the same codec as the
  other hemi-octahedral ones and decodes them from r and g: the PNG's RGB is a normal of the game's (r, g), its alpha
  the game's b, and the game's a is overwritten. Inverting VRF's decode gives back r (brass 0.238 against the game's
  0.240, leather top grain 0.445 against 0.452, silk 0.886 against 0.889) and g (0.50); the alpha holds b (brass 0.239,
  silk 0.469 against 0.472). Half the normal (a) is in no file.
- **What the viewer passed (fixed).** Since `fix-glove-relief` every normal sample is re-encoded for the compositor,
  which gave back the game's r and g but put them in the wrong places: r (roughness) in a, the normal's half, and the
  PNG's normal x and z in r and b, as roughness. Brass and glossy plastic read 0.28 and 0.89 instead of 0.24; suede and
  silk too glossy; and the roughness in a leaned the textiles' normals by 3° to 84° (suede about 66°). The compositor
  now gets r and g from the encoding, b from the alpha, and a flat (`SURFACE_NORMAL_READ`, `lib/materials/glove-look.ts`).
- **Classic gloves aren't affected.** Their combos (0 and 2) read only x and y of every normal (the glove model's,
  detail, damage), as does combo 7 of the glove model's own normal.

**Checks.** All 94 glove finishes captured through `/combo?capture=1` before and after (Karambit | Doppler (Ruby), seed
1, float 0.15 or the kit's nearest): the 22 newer finishes change, on the gloves only (11 to 13% of the frame; 1.3% by
more than 8 levels on Pillow Punchers to 8.4% on Sunburst); the 72 classic ones and knives alone (`view=orbit`: Karambit
| Doppler (Ruby), M9 Bayonet | Case Hardened, Flip, Classic) are byte-identical, as is a second capture of the same
build. Plum Quill's leather is more even and less glossy, Sunburst's plastic glossier, Wave Chaser's silk less washed
out. Combo Skin's screenshots of the newer gloves need redrawing: the worker's `RENDER_REVISION` is 6.

Left:

- **The lost half of the textile normals.** The game's a channel of the surface and substrate normals is in no
  exported file, so their relief keeps only its g half (one diagonal). Exporting these textures undecoded (their codec
  is in the vtex's edit info) would give the compositor all four channels as the game stores them; that needs a new
  asset release and the viewer reading those textures as they are.

## Safari (branch `safari-fix`)

**Seen**: in Safari (macOS 27.2, Safari 27.2, Apple M4 Pro) every composited finish drew wrong; Chrome on the same Mac
was right. Bloodhound Gloves | Charred came out tan with black studs and blotches instead of dark leather with a silver
skull, the Ruby Karambit blue instead of red; every glove type, classic and newer, and every knife finish tried was
off. iOS Safari (the simulator, iOS 26.3) the same, in the studio. Images, tools and logs in
`/Users/bohdan/Documents/cs2-viewer-safari/` on the Mac (outside git).

**Cause**: Safari's `createImageBitmap` ignores `premultiplyAlpha: 'none'`: the bitmap comes back premultiplied, so
a pixel's RGB is zero wherever its alpha is zero, and rounded where alpha is low. The viewer decodes every texture that
way (`lib/viewer/textures.ts`), and its data textures keep values under zero alpha (the Karambit's composite masks have
alpha 0 throughout: Safari read them as all zero; the paint mask, the surface map and the glove AO likewise). The
compositors then paint with empty masks. Measured by decoding the same WebPs in both browsers and reading them back
through WebGL: Chrome's bitmaps and `<img>`s agree byte for byte, Safari's `<img>`s match them, its bitmaps don't. Not
the shaders: no compile or link log, WebGL error or console error in either browser, and Chrome on the Mac runs the
same ANGLE-on-Metal. Every browser on iOS uses Safari's engine, so it has the same limit.

**Fix** (viewer code only, no asset change): `bitmapsKeepAlpha()` decodes a 1×1 PNG of (255, 128, 0) under alpha 0
with the viewer's options, uploads it to a WebGL2 context of its own and reads it back, once per page. Where the
colour survives (Chrome) textures load as before; where it doesn't, they load through an `<img>`, which
WebGL uploads unpremultiplied (three.js sets `UNPACK_PREMULTIPLY_ALPHA_WEBGL` false). In Safari a combo is ready to
capture in 3.0 to 4.2 s from R2 (warm), on average 0.4 s later than before (3.6 s against 3.2 s over the 15 below,
one run each): the `<img>`s are decoded again on upload.

**Checks** (production builds pinned to `3de0d6e58111`, assets from R2; Safari driven by `safaridriver`, Chrome
headless with the worker's flags):

- **Chrome unchanged**: the four test combos (the reference, Bloodhound | Charred with the Ruby Karambit, Big Swell, the
  vanilla Butterfly) and eleven more, captured through `/combo?capture=1` before and after: **pixel-identical** (0
  pixels differ). Combo Skin's screenshots don't need redrawing; `RENDER_REVISION` stays.
- **Safari against Chrome**, the same 15 combos (every glove type: Hand Wraps, Moto, Driver classic and Brocade Crane,
  Sport classic and Violet Beadwork, Bloodhound Charred, Bronzed and Snakebite, Broken Fang, Hydra, Specialist classic
  and Big Swell; knife finishes Ruby, Fade, Case Hardened, Crimson Web, Marble Fade, Scorched, Ultraviolet, Gamma
  Doppler (Emerald), Slaughter, vanilla): the 3D view is identical to Chrome's; only the photo background differs a
  little (Safari resamples it differently: mean 0.7 levels over the frame, max 35). Before the fix the mean was 6 to 10
  levels, up to 255. No console, shader or WebGL error.
- **The studio** (`/embed?…&map=studio`, the gloves alone and the Ruby in Charred in first person) and **iOS Safari**
  (`/combo` on an iPhone 17 Pro simulator, which draws the studio as phones do: Charred, the reference, Big Swell):
  wrong before, right after.

**Safari's limits, for later work**:

- Never rely on `createImageBitmap`'s `premultiplyAlpha: 'none'` (nor assume `colorSpaceConversion: 'none'` is the only
  thing that matters): decode data textures through `<img>` there, or check with `bitmapsKeepAlpha()`.
- Safari's WebDriver needs Develop → "Allow remote automation", `safaridriver --enable` once, and Safari restarted
  after; a second page in one automation session drew at a crawl, so each check used a new session.
- On the Vite dev server a `cs3d:load` posted right after the page loaded was sometimes never acted on in Safari (2 of
  7 loads in fresh sessions; no progress, no error). Not seen in 40 loads of the production build in Safari and the iOS
  simulator; to look at if it ever shows on the site.

## Phase 6: the embed's window (protocol version 2)

Combo Skin moves "View in 3D" into a large window over the page, with the game's actions (inspect on F, light swing on
left click, heavy swing on right click) and the visitor's choice of map and agent, no free camera. The site's spec is
done; this phase is the viewer's side. Everything new is opt-in: without the new parameters and commands the embed
behaves as protocol version 1, so today's site and the screenshot worker keep working. Two parts, one branch and pull
request each. Checks, tools and images in `C:\cs2-data\reference\compare\p6\` (tools: `C:\cs2-data\tools\p6-check.mjs`,
`phone.mjs`, `combo-capture.mjs`).

### A: protocol version 2 (branch `phase6-protocol`)

Status: **done, in review**. The contract is [embed.md](embed.md) ("Version 2").

- [x] `cs3d:ready`: `version: 2`, `features` (`map`, `agents`, `input`, `keys`, `first-frame`; `attack` comes with part
  B), `maps` / `defaultMap` (from `maps.json`: ids `[a-z0-9_]` up to 32, names up to 40, never the studio),
  `agents` / `defaultAgent` (every built agent's index; 5404). `ready` now waits for `maps.json` and `agents.json`
  (both were fetched at start already).
- [x] Maps: `map` in the URL and in `cs3d:load`; left out, the default; anything else `unknown-map` (not retryable);
  `map` in `loaded` and `state`. A map whose files fail is `assets-unavailable`, never the studio.
- [x] Phones draw the map in `/combo` (`mapOnMobile`); the studio stays for the app's own pages, where phones still get
  it.
- [x] Same combo, another agent or map: only the map changes (no reload) or the combo is drawn again with the new arms
  (from the cache), the last frame, background included, frozen over it. On failure the old scene stays or is put
  back, with `kept: true`. `kept` is on every `cs3d:error` (also `true` for a refused capture).
- [x] `input=game`: mouse clicks play the swings (nothing until part B), F the inspect, Escape posted as `cs3d:key`;
  touch and pen do nothing; the orbit and the fixed inspect don't move with the mouse; no pointer lock; a click
  focuses the document.
- [x] First frame: `cs3d:loaded` after two frames drawn with the combo in place (`SkinViewer.whenDrawn`), in every mode.
- [x] Unknown URL parameters: ignored, as in version 1 (`comboFromParams` reads only the combo's keys, and the page
  reads `view`, `map`, `ui`, `capture`, `debug`, `input` by name; main reads its own the same way, so `input=game` and
  `map` reach an older embed harmlessly).
- [x] Narrow views: first person already kept 16:9's horizontal angle on views narrower than 16:9 (phase 2C,
  `viewmodelVerticalFov`); wider views and `capture=1` keep the vertical angle. Nothing changed.
- [x] The test host: version, features, map and agent lists, unknown map and agent, attacks, `input=game`, Escape, a
  placeholder until `loaded`.

How it's built: `ComboRunner` loads a "scene" (combo, view, map) and keeps the last one drawn; `SkinViewer.setMap`
returns whether the map is in (`MapStage.load` now says so; the old map stays on failure) and the embed turns the
veil off (`mapVeil: false`): the page's frozen frame (`snapshotCanvas(true)`, with the background) covers the change.
`setCameraInput(false)` turns off the orbit's rotate, zoom and pan and the fixed inspect's drag and wheel.
`SkinViewer.swings` / `swing('light' | 'heavy')` map onto the viewer's attack list (primary, alternating; secondary).

#### Checks (part A)

All on this PC with the production build pinned to `3de0d6e58111`, assets from R2, headless Chrome.

- **Capture mode unchanged**: the four test combos (the reference; Bloodhound Gloves | Charred, seed 42, float 0.2,
  with the Ruby Karambit; Specialist | Big Swell; the vanilla Butterfly in Crimson Kimono) through `/combo?capture=1`
  before (main) and after: **byte-identical PNGs**. Screenshots don't need redrawing; `RENDER_REVISION` stays.
- **Protocol** (`p6-check.mjs protocol`, 20 checks, all pass): `ready`'s fields; `loaded` echoes the map; the same
  combo with the map named loads in 0.1 s (nothing to change); an unknown map and `studio` give `unknown-map`, `kept`;
  `getState` then still says the old request; another agent loads (2.6 s, warm); an unknown agent is `kept`; an
  unknown map with another combo and an unknown knife are not `kept` (version 1's behaviour); `setView` keeps the
  map; `cs3d:attack` is ignored without the feature.
- **Kept on a failed load** (`keptfail`): Bloody Darryl's files blocked, a change of agent gives
  `assets-unavailable`, `kept`, `retryable`; Ricksaw is drawn again and `getState` says `loaded`; unblocked, the agent
  loads.
- **Input** (`input`): after a click, F plays the inspect; Escape posts `cs3d:key` and G nothing; a drag and the wheel
  don't move the orbit view.

#### Phones (part A)

Chrome's device mode (393×852, pixel ratio 3, touch, iPhone user agent; `phone.mjs`), cold, the reference combo by
URL. The canvas draws at pixel ratio 2 (the viewer's cap), adaptive resolution on.

| | Studio (main, version 1) | Vertigo (part A) |
| --- | ---: | ---: |
| Downloaded | 32.81 MB, 72 requests | 34.50 MB, 76 requests |
| The map's files | | environment EXR 1.33 MB, background 320 KB (`-3840.webp`: a tall view covered at ×2 needs it), scene 1 KB, `maps.json` |
| Loaded, no throttling | 2.6 s | 2.9 s |
| Loaded, CPU 4× slower and 10 Mbit/s | 30.9 s | 33.9 s |

So a phone downloads 1.7 MB (5%) more for the map. Nothing else changed for phones: the bulk is the same 29 MB of
textures. Device mode measures layout, input and bytes, not a phone's GPU; a real phone still has to be tried (the
branch has no preview address: Pages builds `main` only). Lighter options, not done: a half-size texture set for
phones (most of the bytes; needs new assets), a smaller EXR for phones (1.3 MB), the background capped at 1.5× on
phones (about 170 KB).

### B: attacks (branch `phase6-attacks`)

Status: **done** (PR #14; uploaded as release `71979e622923` on 2026-11-10). `features` gains `attack`.

- [x] Where the game keeps them: each knife's folder `animation/anims/viewmodel/knife/<folder>/` has `light_hit1/2`,
  `light_miss1/2`, `heavy_hit1`, `heavy_miss1`, `light_backstab`, `light_backstab2`, `heavy_backstab` (the Navaja has
  no `heavy_hit1`; the Shadow Daggers also `light_miss3`–`5`, `heavy_miss2` and `all_*_anims`; the Falchion
  `heavy_miss1_noflip`). The knife viewmodel graphs (`animation/graphs/viewmodel/viewmodel_knife.vnmgraph`, its
  variations per knife, and the Butterfly's, Karambit's and Talon's own) list exactly `light_miss1`, `light_miss2`
  and `heavy_miss1` among their misses: `LightMiss` is a parameterized selector over 1 and 2 on `attack_variation`,
  `HeavyMiss` one clip. The extras above aren't used by any graph.
- [x] Chosen: the misses, `light_miss1` / `light_miss2` alternating for the light swing (the first after a knife is
  drawn is 1) and `heavy_miss1`. The game's code sets `attack_variation`; how (for example after a pause) isn't in the
  files, so the viewer simply alternates. **Every one of the 20 knives has all three**; none lacks a clip.
- [x] The build: `ATTACK_CLIPS` in `build.mjs`, `firstperson/attack/<item>/<name>.json` (the inspect's format, the
  knife's own track included) and `attack_index.json`. 60 clips, 3.9 MB (about 60 KB each), fetched at the first
  swing, or right after the combo is drawn with `input=game`.
- [x] The embed: `cs3d:attack { id, attack }` (`light`, `heavy`; anything else `bad-params`, `kept`), `actions` in
  `cs3d:loaded` (`inspect`, `light`, `heavy` as built; empty in the orbit view), the clicks of `input=game`. The
  viewer's swings prefer the misses (`primaryAttacks`, `secondaryAttack` in `lib/data/attacks.ts`), which also
  changes the app's own attack menu from hits to misses.
- [x] The upload (below).

#### Checks (part B)

- **Capture mode unchanged**: the four test combos through `/combo?capture=1` with part B's viewer (release
  `3de0d6e58111`): byte-identical to before part A.
- **Attacks** (`p6-check.mjs attack`, local assets, all pass): `features` has `attack`; `loaded` lists inspect, light
  and heavy for all 20 knives and nothing in the orbit view; two light swings play different clips, the heavy a third
  (`SHEET-swings.png`); a swing cuts the inspect; `kick` and a missing value are `bad-params`, `kept`; right click
  plays the heavy; a touch plays nothing.
- **The pipeline's full check** (`node pipeline\check.mjs --out p6-check`, local assets with the clips, then
  `--shaders`): **all 753 pass** (576 knife finishes, 94 glove finishes, 20 knives in first person, 63 agents; average
  warm loads 1.0 to 1.7 s) and all 1,158 compositing shaders compile and link. Sheets in
  `C:\cs2-data\reference\compare\p6-check\`.

#### Where it stopped

Parts A (#13) and B (#14) are merged and deployed, and release `71979e622923` is live. Next: the site's window. Left
for later: more maps (each needs its vanity VPK and an in-game screenshot, see the pipeline README), a real phone (iPhone)
on Vertigo, a lighter mode for phones (half-size textures, a smaller EXR), how the game picks `attack_variation`
(the embed alternates), and the map's background on tall views (cropped at the sides by `object-fit: cover`).

#### The upload (2026-11-10)

From `main` after both merges (pipeline code unchanged since the build: the build, `compress.mjs` and `hosting.mjs`
rewrote nothing and staged the same release), `node pipeline\upload.mjs --dry-run`, then `node pipeline\upload.mjs`.
Release **`71979e622923`**. Against what the bucket held (the 2,402 objects of release `3de0d6e58111`):
**1,507 new objects, 38.0 MB (38,020,496 bytes), all under `r/71979e622923/`** (viewer data 339 files 16.2 MB, of
which the 60 attack clips 3.9 MB and the new `attack_index.json`; the shaders 1,160 files 19.7 MB and the maps 8 files
2.1 MB, copied unchanged into the new release folder), **no new `g/` file**, and `release.json` replaced last. Nothing
is deleted; the old release stays. Sent 1,508 files with the pointer; the bucket now holds **3,909 objects, 784.8 MB**,
and every one of the manifest's 2,462 files is there with its size and MD5.

Checks after the upload:

- `https://assets.combo.skin/release.json` names `71979e622923`.
- `attack_index.json` and four clips (the Karambit's three, the Butterfly's heavy) answer 200, `application/json`,
  `Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin: https://view.combo.skin`;
  another origin gets no CORS header.
- `https://view.combo.skin/combo?<reference>&input=game` in headless Chrome (`C:\cs2-data\tools\p6-live.mjs`):
  `cs3d:ready` version 2 with `attack` in `features`, release `71979e622923`; `cs3d:loaded` with `actions`
  `inspect`, `light`, `heavy` on `de_vertigo`; a left click, a right click and F each play (`SHEET-live.png`, the
  left swing frame by frame in `SHEET-live-seq.png`); no console error or failed request.
- The reference through `/combo?capture=1`, on `view.combo.skin` and with `main` built pinned to `71979e622923`:
  **byte-identical** to the capture before part A. Screenshots don't need redrawing.

**Order matters** (kept for the next release with viewer-visible data). The live viewer follows `release.json`, and main's code (version 1) turns a click on `/combo`'s
view into a swing as soon as the release has clips: today's site would start swinging on clicks. So upload only once
parts A and B are merged and deployed (then the clips only play with `input=game` or `cs3d:attack`). Until the upload,
part B's viewer lists `attack` but `actions` has no swings (the old release has no clips). The screenshot worker's
build is pinned to its release and isn't affected either way.

## Live look (branch `live-look`)

Status: **done, in review**. Combo Skin's playground (its spec 033) changes each item's float and seed with a slider;
through `cs3d:load` each change rebuilt the item, uploaded every texture again and made a new knife composite: about
0.4 s on a fast Mac, 1 to 1.8 s with the CPU throttled 6×, with the frame frozen and thawed. The contract is
[embed.md](embed.md) ("Live look").

- [x] `cs3d:setLook { id, look }` (any of `knife_float`, `knife_seed`, `gloves_float`, `gloves_seed`) and
  `cs3d:lookDrawn { id, combo, ms }`; feature `look`. The checks are `look.ts` (no imports but types, so
  `test/embed-look.test.mjs` runs it in Node), then `resolveCombo` on the combo with the look.
- [x] Per item: `SkinViewer.setWeaponLook` (the knife's composite drawn once, through `WeaponFinish.setLook`) and
  `setGloveLook` (the gloves and the viewmodel). `setFloat`, `setSeed` and `setViewmodel` each redraw both items,
  which made every knife change pay for the gloves' composites (about 40 ms of GPU a frame on the Mac).
- [x] `ComboRunner.setLook`: drawn on the next animation frame, the latest values only; superseded by a newer look or
  any load; folded into a running load, rebuild or restore (`show` reads the look from `current`); `current` and
  `drawn` keep the look, so a rebuild, `setView` and a `kept` restore draw it.
- [x] Refused with `capture=1`; the load path draws exactly as before.
- [x] The test host: each item's float slider and seed field, one `cs3d:setLook` at a time.

#### Checks

On a Mac (Apple silicon), production builds with the hosted assets, headless Chrome.

- **Capture mode unchanged**: the reference, Bloodhound Gloves | Charred (seed 42) with the Ruby Karambit,
  Specialist | Big Swell and the vanilla Butterfly in Crimson Kimono through `/combo?capture=1`, `main` and
  `live-look`: byte-identical PNGs (and identical on a second run). `RENDER_REVISION` stays.
- **Live look** (29 checks, all pass): one `lookDrawn` with the new float and no `progress`, `loaded` or frozen frame;
  a knife change draws the knife's composite once and no glove composite, a gloves change both hands once and no
  knife composite; ten looks in one task drawn once, only the last answered; a load right after a look supersedes
  it; every refusal `bad-params` with `kept` and the state unchanged; a float 0.00005 past the range drawn at its
  end; `cs3d:state` with the look and the last load's `loadId`; a lost context rebuilt with the look, one sent during
  the rebuild included; a `setView` round trip, with a gloves float set in orbit; an unknown agent after looks kept
  with the look on screen; a vanilla knife's knife fields refused and its gloves changed; nothing asked yet refused
  with `kept: false`; `capture=1` refused.

## Glove cloth (branch `fix-glove-cloth`)

Sport Gloves | Occult's red panels were more saturated and orange than in the game, and Driver Gloves | Hand Sweaters
still shone like plastic across the back of the hand. One cause for both: the viewer's stand-in for the game's cloth
lighting. Viewer code only, no asset changed.

- **Not the composite.** Occult's velvet comes out of the compositor at the texture's own crimson (86, 22, 34; the
  texture's average 85, 21, 32): its surface layer's colour matrix is the identity, and its tint ids (only 4 and 5, the
  gold print, cover anything) are converted as after Plum Quill's fix. The extra saturation came at lighting time.
- **What the game does.** The glove model renders with `csgo_character`. Its cloth shading is a material bool
  (`g_bClothShading`, from `F_CLOTH_SHADING`), not a static combo, read from its pixel shader (aniso gloss on, the
  glove's combo). The cloth mask is the metalness map's z where it isn't metal (`m.z · (1 − m.y)`). Where it is 1 the
  GGX lobe is lerped out, for direct light and the environment, and its multi-scatter compensation with it; a Charlie
  sheen (Neubelt visibility, α = roughness², the same composited roughness) takes its place. The sheen colour is the
  specular F0: `saturate(g_flSheenTintColor · √albedo · g_flSheenScale)`, the tint white unless the material sets it
  (sRGB). The diffuse stays a full Lambert albedo under it. The √ is why cloth looks paler and less saturated in the
  game's pictures, and Occult's scale of 4 clips its sheen to a pale pink (1, 0.36, 0.50).
- **What the viewer did.** A sheen of the albedo's own colour times min(1, scale / 2) at a fixed roughness of 0.6, a
  quarter of GGX on top, and three.js's darkening of the base under the sheen (1 − 0.157 · max(sheen colour)).
- **The fix.** The resolve now writes the cloth mask as the game takes it, the sheen colour per texel (`SHEEN_COLOR`)
  with the material's scale and tint, the specular intensity as 1 − cloth (three's F0 and F90 are then 0 on cloth: no
  GGX and no multi-scatter), and the composited roughness again in the ORM map's alpha for the sheen
  (`sheenRoughnessMap`, floored at three's 0.07). The material's sheen reads those maps, and the base is no longer
  darkened under the sheen (`keepBaseUnderSheen`). Left out: the game's Schlick Fresnel on the sheen and its extra NoL
  on direct light; the look didn't need them.
- **The roughness, corrected.** The knit on the back of Hand Sweaters reads about 0.46 since `fix-glove-looks` (the
  pattern layer's 0.431 where the argyle covers it), not "about 0.8" as noted there. `fix-glove-wear` and
  `fix-glove-roughness` moved it by 0.01 to 0.02; `fix-glove-wear` did make the knit cleaner and brighter, so its shine
  showed more. The quarter specular was fitted on the wrong premise.
- **Left.** On Vertigo, Occult's velvet is a little warmer than in the game's inventory picture (its green and blue even,
  where the picture has more blue): Vertigo's sun is warm (linear blue 55% of red), the picture's rig neutral. The
  material holds the game's values (the sheen map on the velvet reads 255, 91, 127).

**Checks.** All 94 glove finishes captured through `/combo?capture=1` before and after (Karambit | Doppler (Ruby), seed
1, float 0.15 or the kit's nearest). By the share of the frame that changed by more than 8 levels:

- **Large (over 3%): 18**: Occult 8.2%, Big Game 8.0%, Hand Sweaters 6.9%, Imperial Plaid 6.0%, Cloud Chaser 5.9%,
  Convoy 5.1%, Emerald Web, Crimson Web, Forest DDPAT, Queen Jaguar, Foundation, Buckshot, Badlands, Slingshot,
  Scarlet Shamagh, Superconductor, Pandora's Box, Lt. Commander (4.0 to 3.0%).
- **Medium (1 to 3%): 36**, among them Amphibious, Crimson Kimono, Field Agent, Marble Fade, Snow Leopard, Black Tie,
  Crimson Weave, Red Racer, Racing Green, Fade, Violet Beadwork, Brocade Crane and Brocade Flowers.
- **Small (0.1 to 1%): 28**: the Moto, Hydra, Bloodhound and Broken Fang finishes, Hand Wraps | Leather and Duct Tape,
  Seigaiha, Omega, Blaze, Blackbook, Chocolate Chesterfield.
- **Slight (under 0.1%): 7**: Plum Quill, Lime Polycam, Charred, Pillow Punchers, Wave Chaser, Big Swell, Nocts.
- **Unchanged: 5**: King Snake, Diamondback, Sunburst, Ultra Violent, Vice (no cloth).

Knives alone (`view=orbit`: Karambit | Doppler (Ruby), M9 Bayonet | Case Hardened, vanilla Flip and Classic) are
byte-identical, as is a second capture of the same build. Combo Skin's screenshots of the changed gloves need
redrawing: the worker's `RENDER_REVISION` is 7.

## Knife idle moves (branch `knife-idle-moves`)

Status: **built, not released**. In first person each knife only breathed (its `idle1` looped). The game plays a move
now and then (a flip, a spin, a look at the blade) and blends inspects and swings in and out by its graph.

**What the game's files say.** The knife graphs (`animation/graphs/viewmodel/viewmodel_knife.vnmgraph` with a variation
per knife that only swaps clips, and the Butterfly's, Karambit's and Talon's own graphs) have the state machine
`actions/Idle/SM`: the state `Idle` loops `idle1` and raises `WPN_IDLE_COMPLETE` in each loop's last 0.1 s; the state
`IdleBreaker` plays one clip from a selector over `idle1`, `idle2`, `idle3` on `idle_variation` (no weights, missing
clips skipped). It is entered on `action_reset` with `action == action_idle`, blended in over 0.2 s linear, and left
when the clip completes, blended back over 0.2 s linear. **17 knives have one move, `idle2`** (none has an `idle3`;
Bowie, Falchion and Shadow Daggers have none). When a move starts and which one is set by the game's code, not the
files.

| Transition | Shared graph | Karambit | Butterfly | Talon |
| --- | --- | --- | --- | --- |
| Idle or inspect → swing | cut | cut | cut | cut |
| Swing → idle | 0.2 s linear | 0.2 s linear | 0.2 s linear | 0.2 s linear |
| Inspect → idle | 0.3 s InOutQuad | 0.3 s InOutQuad | 0.3 s InOutQuad | 0.3 s InOutQuad |
| → inspect, fully in Idle | 0.4 s | 0.3 s | 0.2 s | 0.3 s |
| → inspect, otherwise | 0.65 s | 0.65 s | 0.2 s | 0.3 s |

(The shared graph and the Karambit's switch on `WPN_STATE_IDLE` being fully in its state; the Butterfly and Talon have
one value.)

- [x] The build: `firstperson/idle_moves/<item>/<name>.json` (the inspect's clip format) and `idle_moves_index.json`,
  found from the graph whose clips include the knife's idle ([asset-format.md](asset-format.md)). 17 clips, 1.57 MB
  (62 to 240 KB each; Classic and Butterfly the longest, about 4 s), about 0.28 MB compressed.
- [x] The viewer (`lib/viewer/knife-idle.ts`): one move after a random 3 to 6 breathing loops, starting only at a loop
  boundary, blended in and out over 0.2 s; the breathing restarts where the move's blend out begins. The first move
  after the knife appears waits only 1 or 2 loops (2 to 4 s), counted from the knife's first frame, where the breathing
  starts; if the moves arrive after that, it plays at the next loop's end. An inspect or a swing sets the wait back to
  3 to 6. **The waits, `IDLE_MOVE_WAIT_LOOPS` and `IDLE_MOVE_FIRST_WAIT_LOOPS`, are chosen by eye, not from the game
  files** (the game's timing is in its code); they may be timed in the game later. A move due while the page was hidden
  is skipped, not joined halfway.
- [x] Inspects and swings take over from breathing or a move with the table's blends; the idle starts again from the
  clip's end.
- [x] **Changed from before:** an inspect used to snap in, and every inspect and swing snapped back to the idle's first
  frame with the breathing at an arbitrary phase. Now the inspect blends in by the table, the return blends 0.3 s
  InOutQuad from an inspect and 0.2 s linear from a swing, and the breathing restarts at its start. Swings still cut
  in, as in the graph.
- [x] Screenshots (`capture=1`) and reduced motion: breathing only, as before; the moves aren't fetched. An older
  release without `idle_moves_index.json` just breathes.

#### Checks

On the PC, the branch's dev build with a local asset build, headless Chrome on a stepped clock.

- **Capture unchanged**: the worker's e2e (its 4 combos and the no-seeds combo, hosted release `71979e622923`) from
  `main` and this branch: all 13 PNGs byte-identical. With the local assets (moves included), Karambit | Doppler
  (Ruby), vanilla Butterfly, vanilla Classic and Bowie through `/combo?capture=1`: byte-identical. `RENDER_REVISION`
  stays.
- **Moves in the embed**: Classic, Butterfly and Karambit each start their move at a loop boundary and blend back;
  Classic's 4 s move with the breathing back 0.2 s before its end and the next move set 6 loops later. An inspect
  during Classic's move (0.4 s in, 0.3 s back), a swing during the Butterfly's (cut in, 0.2 s back). Bowie (no move)
  breathes; a 404 on the moves index breathes, no error; reduced motion breathes and fetches nothing.
- **The app** (`/skin/…?fp=1`): an inspect during the Karambit's move (0.3 s in), a swing during the M9's.
- Unit tests (`test/knife-idle.test.mjs`): the schedule, the blends, the late start, every knife's inspect blend.

## Knife inspect input (branch `knife-inspect-input`)

Status: **built; its assets are live** (release `e80370d7ea51`), the viewer goes out when the branch is merged. Before, F
restarted the inspect at every press and always played `lookat01`.

**What the game does.** The clips, weights and blends are from the game's files (1.41.9.5). Which key does what is in
the game's code, so F and R were checked by hand in the game.

- **F during an inspect is ignored**, to its end (checked in the game). The graph can restart it (`action_reset` with
  `action_inspect`, into a twin state): F does that only after R.
- **R ends the inspect, later** (corrected on branch `knife-reload-inspect`, see "R then F" below; first built as an
  immediate return). No knife graph has a reload and no knife a reload clip.
- **Each inspect is chosen again** by `inspect_variation`, at random (seen in the game on the Butterfly, F alone).
  Weights 2:1 for `lookat01` and `lookat02`, 2:1:1 on the Butterfly (`lookat03`), none set on the Talon (equal here).
  Bayonet, Bowie, Flip, Gut, Huntsman, Karambit, Kukri, M9, Navaja and Shadow Daggers have only `lookat01`.

- [x] The build: `firstperson/inspect_choices.json` and 11 clips, 3.24 MB, about 0.84 MB compressed
  ([asset-format.md](asset-format.md)). One knife's first person: 42 to 105 KB more compressed, 137 KB for the Butterfly, only
  the index for the ten with one inspect. Fetched after the knife is drawn, never for screenshots.
- [x] The viewer, full and embed: F, the inspect button and `cs3d:inspect` follow the same rule; R in the full viewer and
  with `input=game`. An older release always plays `lookat01`.
- Left out: holding F (the game loops the inspect's middle, `WPN_INSPECT_LOOP`), F refused at the start of a swing
  (`WPN_BLOCK_INSPECT`), and the inspects for just after drawing the knife or a heavy swing (`lookat01_draw`, `_transfix`).

#### Checks

- **Capture unchanged**: the worker's e2e (its 4 combos and the no-seeds combo, hosted release `fff60a27e6dc`) from
  `main` and this branch: all 13 PNGs byte-identical. `RENDER_REVISION` stays.
- **Live**, local assets, real key presses, Karambit, Butterfly and Skeleton in the embed (`input=game`) and the full
  viewer: F seven times within one inspect plays one inspect; R then F starts a new one; R and F alternating ten times
  a second takes every press; R in the idle or a swing does nothing.
- An older release (404 on `inspect_choices.json`): always `lookat01`, no error. Capture fetches none of it.
- Unit tests (`test/knife-idle.test.mjs`): F during an inspect and a swing, R, R then F's blends, quick R and F without a
  jump, the choice by weight.

## Knife inspect: R then F (branch `knife-reload-inspect`)

Status: **built, not released**. No new clips, no asset release: an older one works the same. Before, R blended back to
the idle at once, so R and F pressed quickly over and over hung near the idle.

- **R** has nothing of its own to trigger: Inspect goes to Idle only on `action_idle` or no action (0.3 s InOutQuad).
  The inspect **plays on for 0.4 s** (`RELOAD_HOLD`), then goes back. When the action changes is in the game's code, so
  **the 0.4 s is measured by eye, not from the files**.
- **F within the 0.4 s** drops that return and **starts the inspect again over the pose on screen**, chosen again by
  the weights: the graph's transition below. So the Bayonet and the M9 stay raised near the inspect's start, with the
  left hand gone, while R and F are pressed over and over.
- **Not inside the clip's `WPN_BLOCK_INSPECT` events**: there the inspect goes on (the return is dropped too, by eye).
  Karambit 0 to 0.567 s, Butterfly `lookat01` 0.3 to 0.667 s, and parts of the Butterfly's other two, the Talon's two,
  the Stiletto's `lookat01` and the Classic's `lookat02`. So the Karambit spins on and the Butterfly flips on.
- F later, on the way back or in the idle: a new inspect, with the blends of the idle moves' table.

- **The left hand in blends**: its goal (`wpnHand_L`) hangs from the weapon, so blended bone by bone it swung round with
  a turning knife and took the left arm across the right hand, most on the Karambit's way back to the idle. In a blend
  it now goes straight from place to place (`straightenLeftHand`): the arm comes back up from the bottom left. The
  clips' own poses are as they were.

| Restart | Shared graph | Karambit | Butterfly | Talon |
| --- | --- | --- | --- | --- |
| Blend, InOutQuad | 0.3 s | 0.2 s | 0.2 s | 0.2 s |
| Starts in the clip at (`m_flTimeOffset`, read as seconds) | 0 | 0.15 | 0.071 | 0.1 |

#### Checks

- **Capture unchanged**: the worker's e2e (its 4 combos and the no-seeds combo, hosted release `e80370d7ea51`) from
  `main` and this branch: all 13 PNGs byte-identical. `RENDER_REVISION` stays.
- **Live**, real key presses: Bayonet, M9, Butterfly and Karambit in the embed (`input=game`), recorded at about 90
  frames a second: F, R; F, R, F; R and F every 0.12 s. In the full viewer the M9 and the Karambit: F alone ignored,
  R then F, R alone, R in the idle.
- Unit tests (`test/knife-idle.test.mjs`): the 0.4 s and the return, R near the clip's end, each knife's restart, the
  clips' blocked parts, a swing after R, R and F mashed.

## Three knives closer to the eye (branch `knife-idle-pose`)

Status: **built, not released**. No new clips, no asset release. The Shadow Daggers, the Bowie and the Falchion filled
the view in first person: hands bigger than on the other knives, cut at the edges, little of the wrists.

**Not a wrong pose.** The clips the viewer plays are the game's. Their graphs are the shared knife graph, node for node
but for `IdleBreaker/idle2`, which has no clip (they have no idle move), and `idle1` itself holds the hands closer.
Hands at `idle1`'s first frame, inches from the eye (forward, left, up):

| Knife | Right hand | Left hand |
| --- | --- | --- |
| M9 (the others are the same or within 0.2, but the next four) | 16.5, -5.6, -6.2 | 22.1, 8.9, -8.3 |
| Karambit, Talon | 16.3, -4.2, -5.1 | 20.1, 10.3, -6.3 |
| Bowie | 13.8, -6.9, -5.9 | 22.1, 8.9, -8.3 |
| Falchion | 13.9, -5.2, -6.5 | 14.8, 10.8, -7.2 |
| Shadow Daggers | 12.1, -4.9, -8.0 | 14.8, 11.4, -5.7 |

All 45 first-person clips of the three end in that pose, the idles have no root motion, and neither the graphs nor
`weapons.vdata` has an offset per knife. The cause is the viewer's default framing (FOV 54, offsets 0.75 / -1 / 2): it
brings the hands closer, which suits the other knives and is too much for these.

- [x] These three have their own default framing (`framingFor`, `viewer-options.ts`): **FOV 68, offsets 2.5 / 0 / 0**,
  within the game's settings. The same for the idle, inspects and swings, so they line up as before.
- [x] A framing somebody chose (the panel, the embed's `viewmodel_fov` / `viewmodel_offset_*`) holds for every knife. One
  equal to the common default counts as not chosen. The panel's sliders show the framing in use.
- [x] The Bowie then showed its left arm up to the elbow: its left hand sits further right than on the other knives, so
  the forearm crosses the view from the left edge. Its own framing, **FOV 64, offsets -2 / 0 / 0**, moves both hands
  left and the forearm mostly out of view; picked by eye from renders of six framings next to the M9.

#### Checks

- All 20 knives through `/combo?capture=1` at 1600x900, before and after: the three change, **17 byte-identical**.
- The three live: inspect, light and heavy swing, back to the idle; switching to the M9 and back; a phone held upright.
  In the full viewer: the sliders, left hand, reset.
- The worker's e2e passes. Its combos have none of the three knives.
- **Screenshots**: only combos with the three knives need redrawing, so `RENDER_REVISION` stays.
- Unit tests: `test/viewmodel-framing.test.mjs`.

## Phase 6 notes (from phase 5)

- **Measure on the Mac**: cold and warm per combo, and whether Metal compiles the v2 glove's combo 7 faster.
- **A warm shot's 2.8 s**: split it (load, still frames, `toBlob`, the transfer) before optimising; the PNG encode of
  1920×1080 is likely a large part. A queue of thousands at 3 s is a few hours, fine for now.
- **Ctrl+C on Windows** wasn't tried (Node can't send a child process SIGINT on Windows); the stop path is covered by
  the tests and will be seen on the Mac.
- **The site's View in 3D** must leave seeds out exactly as the job does (null → left out), or the 3D view and the
  screenshot differ.
- **RENDER_REVISION**: the worker has its own (1, `src/main.mjs`) and warns when a job's differs. Raise both when the
  viewer changes how combos look.

## Phase 5 notes (from phase 4)

What the screenshot worker needs from the embed (not built yet):

- **A fixed frame**: 1920×1080 with `ui=0`, pixel ratio 1 and no adaptive resolution, so every shot has the same size
  and framing: a parameter (for example `frame=1920x1080`) that fixes the canvas instead of following the window.
- **A "ready to capture" event**: `cs3d:loaded` comes when the combo is drawn, but a shot needs a frame known to be
  final: every texture uploaded, the composites rendered, the background in, the idle animation at a fixed time (or
  paused) and the hands' sway off (the older embed's `viewmodel_sway`; not in `/combo` yet). Proposal:
  `cs3d:captureReady { id, release }` after two drawn frames with nothing loading, and a command
  `cs3d:capture { id, width, height, format }` answered with the image (as `/embed`'s `cs3d:screenshot` does), so the
  worker doesn't depend on the browser's own screenshot.
- **A pinned release**: the worker's build with `VITE_ASSET_RELEASE`, so a shot names the data it was taken with
  (`release` is in `ready` and `loaded` already).
- **Context loss**: a lost context during a shot should end in a retry in a fresh page (the embed rebuilds once, then
  reports `context-lost`).
- **Its origin**: if the worker frames the embed from a page of its own, that origin goes on the list in `origins.ts`
  and in `frame-ancestors`; a worker that opens `/combo` itself, not framed, needs neither.
- The v2 gloves' first compile (several seconds, part A) dominates a cold shot: keep one browser and profile warm
  between shots (Chrome's shader cache on disk).

## Phase 4 notes (from phase 3)

- **The viewer's address**: CORS on the bucket allows `https://view.combo.skin` and `https://combo.skin` (and the local
  dev and preview ports). Build the deployed viewer with `VITE_ASSET_BASE=https://assets.combo.skin`; it then follows
  `release.json`. The embed could report its release in `cs3d:ready`, so a page (and a screenshot) knows which data it
  showed.
- **WebGL context loss**: part A's shader check lost its WebGL context after an 8.8 s cold compile (weapon combo 5), and
  every later compile failed with an empty log until a new context was made; the v2 glove's combo 7 takes 4.5 s cold on
  this PC, longer on slower GPUs. The embed and the screenshot worker must recover from it: listen for
  `webglcontextlost` on the canvas (call `preventDefault()` so the browser may restore it), drop the GPU resources, and
  on `webglcontextrestored` (or with a new renderer, if it doesn't come) rebuild the materials and reload the current
  combo; post an event (for example `cs3d:error` with a reason) so the host page can show the combo's screenshot
  instead. The screenshot worker should retry a shot whose context was lost in a fresh page. To test: a slow machine,
  or `WEBGL_lose_context`'s `loseContext()` from the console.
- **First load**: about 33 MB per combo from R2, 4 to 5 s on this PC and connection (part C: 9.8 s at 50 Mbit/s,
  32 s at 10 Mbit/s); later combos with the same gloves or agent fetch only what differs. A page should load 3D only
  when asked, as planned.
- **Edge caching** of `.json`, `.glsl`, `.glb` and `.exr` depends on the cache rule for `assets.combo.skin` (Cloudflare
  caches `.webp` by default, not those): see part B's checks.

## Phase 3 notes (from phase 2)

- **Size of everything** (rough, from the copies' file list, not built): 20 knives, 94 glove finishes (72 classic, 22
  newer), 141 agents, 1481 paint kits in `items_game` (the knives' share of them to be counted). The texture folders
  the finishes draw from hold about 2,500 to 3,500 textures; at this build's average (0.68 MB of WebP per texture, PNG
  about twice that) that is **roughly 2 GB of WebP** to host, plus about 1 GB of models and data. Shared files (weapon
  grunge and wear, glove textiles, agents' arms) are counted once.
- **Build time** (rough): extraction about 0.15 s per texture and compression about 0.3 s per texture on this PC:
  **25 to 30 minutes** for everything, if the build stops re-extracting textures it already has (see above); the
  shaders are already all built (about 6 s).
- Each combo still loads its own 30 to 35 MB; long cache lifetimes on the shared files matter more than the total.

## Phase 2 needs (from phase 1)

- **Side-by-side check with the game**: reference screenshots of the combo from the game, taken by you; fix what differs (wear at several floats, pattern seeds, lighting, colour).
- Inspect and knife animation, forearm twist constraints: done in part B.
- **Vertigo**: its `scenes.json` (cameras, lights, light probe, post) and HDR from `de_vertigo_vanity.vpk`, and a way to produce the background video (render it in the viewer from the map's geometry and lightmaps, or another approach to decide).
- Textures as WebP and only what first person needs: done in part C.
- **Newer (v2) gloves** in the build (their compositor data and roll groups), and the 8 skipped weapon combos: done in part D.
- sRGB layer arrays stored as sRGB: done in part C.
