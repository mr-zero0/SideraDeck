# Decisions and deviations from SPEC.md

Each entry records what changed from the spec and why. Update this file whenever a phase deviates.

## Phase 1: config layer and 3D engine

| Spec says | Built | Why |
| --- | --- | --- |
| Textures as `.ktx2` | 2K JPG/PNG from Solar System Scope, loaded with `TextureLoader` | KTX2 encoding needs the `toktx` CLI (not installed). Registry paths are the only thing to change. Still open, see Known limits. |
| Normal / specular maps | Not used | Solar System Scope ships them as `.tif`, which browsers cannot decode. |
| Orbital calculations in a Web Worker | Main thread | Measured: 10 bodies cost 0.066 ms per frame; 9 orbits x 360 samples cost 49 ms once. A worker would add latency and sync code for no gain. The HYG starfield does use a worker. |
| Orbital POV at 2.5x radius | 3x radius (`camera.orbitDistanceInRadii`) | At 2.5x a sphere spans 47 degrees, wider than the 45 degree FOV. Ringed bodies are framed by ring radius. |
| Single Sun light at origin, `ambientLight <= 0.05` | Custom shaders lit by a CPU-computed sun direction, ambient 0.035 | Exact at true scale (float64 on CPU), and enables the Earth day/night terminator with city lights. |
| `tailwind.config.ts` | Tailwind v4 `@theme` in `config/ui-tokens.css` | Tailwind v4 is CSS-configured; the token file is the single source. |
| Spin axis from `axialTiltDeg` | IAU pole + prime meridian from `astronomy-engine` `RotationAxis` | Physically correct orientation and rotation phase. Verified: Earth pole 23.44 degrees from ecliptic north. |
| Body labels via drei `Html` | One DOM label layer positioned by a per-frame projector | drei `Html` throws a React 19 StrictMode unmount error; one layer is also cheaper. Labels hide when occluded by the focus body. |

## Phase 2: HUD and multi-POV

| Spec says | Built | Why |
| --- | --- | --- |
| React Bits `Dock`, `Spotlight Card`, `Chroma Grid` | In-house equivalents: `SpotlightCard`, `Segmented`, dock toolbar, `.chroma-grid` CSS | React Bits components depend on `motion` and ship under MIT + Commons Clause; the spec also bans unrequested decorative animation. The dock has no magnification; the spotlight only moves with the pointer. |
| Surface POV on every body | Disabled for the Sun; gas giants use the 1-bar radius from the registry | A star has no surface. The camera stands on the terminator with the Sun `pov.surface.terminatorOffsetDeg` above the horizon. |
| Milky Way context | HYG stars morph from the sky sphere to true 3D positions (10 units/pc), galactic-plane grid, galactic-centre direction | The catalog only reaches nearby stars, so this is local context rather than a full galaxy model. |
| Telemetry panel | Static NASA values plus live distance to Sun/Earth, light time and heliocentric speed (4 Hz) | Live values come from `astronomy-engine`; the panel never re-renders at 60 fps. |
| Mobile | Telemetry card hidden below 640 px | The card would cover most of a phone screen; the AI guide shows the same body facts. |

## Phase 3: AI guide and NASA proxy

| Spec says | Built | Why |
| --- | --- | --- |
| Groq -> Gemini -> Workers AI adapters | One OpenAI-compatible adapter for Groq and Gemini, one for Workers AI | Both Groq and Gemini serve `/chat/completions` with SSE. Order, models and URLs are all env vars in `wrangler.toml`. |
| Request carries the focused body's telemetry | Server looks telemetry up in the registry by `selectedBodyId` | Client-sent numbers cannot be trusted as grounding. The server echoes the injected JSON in the `meta` event for the FDE inspector. |
| Failover on provider failure | Failover until a provider delivers its first token within `LLM_TTFT_TIMEOUT_MS` | Once text is streaming the answer is committed; switching mid-answer would mix two models' text. |
| (new) Child-safe routing | Explorer tier excludes Gemini (`excludedProviders` in `ai-config.json`) | Gemini's free tier may use prompts to improve Google products; ages 5-8 should not feed that. |
| (2026-11-25) Gemini model | `GEMINI_MODEL = "gemini-3.5-flash"` | Google returns 404 for `gemini-2.5-flash` on keys created after its retirement for new users. `gemini-3.8-flash` was returning 503 (high demand) when tested. Its free tier allows 20 requests a day, so Gemini is a fallback, not a primary. |
| (2026-11-25) Groq and Workers AI models | `GROQ_MODEL = "openai/gpt-oss-120b"` with `GROQ_REASONING_EFFORT = "low"`; `WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"` | Groq retired `llama-3.3-70b-versatile` (404 `model_not_found`) and Workers AI deprecated `llama-3.1-8b-instruct` on 2026-05-30. gpt-oss spends hidden reasoning tokens inside `max_tokens`: at default effort a short answer used 389 of 414 tokens; at `low` it used 88 of 200, in 0.49 s. |
| Workers AI binding in `wrangler.toml` | Bound in `wrangler.toml` (`[ai] binding = "AI"`) | Cloudflare Pages locks Dashboard binding edits when `wrangler.toml` is present, so `[ai]` must be declared in `wrangler.toml` for production. Requires `npx wrangler login` for local `pages dev`. |
| Curiosity chips | Model ends with `FOLLOWUPS:` + 3 lines; static overviews carry their own 3 chips | One request, no second LLM call. |
| NASA "Mars" API | NASA Image and Video Library search (`images-api.nasa.gov`) | The image library covers every mission in the registry (rover imagery included) with no API key. APOD and NeoWs stay on `api.nasa.gov`. |
| Pre-generated overviews | Hand-written `src/data/overviews.json`, 10 bodies x 4 tiers | No API keys were available to generate them. Every number is checked against the registry by Vitest and by `run_evals.py --static`. |
| Prompt budget & tier tuning | `maxOutputTokens: 650`, `temperature: 0.1`, numbered grounding rules `(1)-(5)` in `config/ai-config.json` | Keeps live responses within each tier's reading-grade band and avoids invented numbers on factual and trap prompts. |
| Config-fingerprinted AI cache | `cacheKey` hashes `sha256Hex` of resolved config/models (`src/shared/ask.ts`, `functions/api/ask.ts`) | Prompt or model updates automatically invalidate stale cached answers; `x-sideradeck-bypass-cache` is honored only when `EVAL_MODE=1` (`run_evals.py --no-cache`). |
| Workers AI numeric chunk repair | `deltas()` converts numeric `response` chunks (`typeof t === 'number'`) and repairs missing leading spaces (`functions/_lib/providers.ts`) | Prevents dropped numeric tokens and concatenated words across streamed Workers AI SSE deltas. |

## Phase 4: evals, PWA, deploy

| Spec says | Built | Why |
| --- | --- | --- |
| Vite PWA plugin | Hand-written `public/sw.js` + `manifest.webmanifest` | Avoids a build-plugin dependency on a brand-new Vite major (8). About 60 lines cover the three caching rules needed. |
| Reading-level check with `textstat` | Numbers are replaced by a word before grading | textstat counts the `.` in `6,378.1` as a sentence end, which pulled Scholar grades from ~8.8 down to ~5. |
| Tier grade bands 1-3 / 4-7 / 8-12 / college | 0-3.5 / 3-7.5 / 7-12.5 / 11-20 | Flesch-Kincaid is noisy on 3-sentence answers; half-grade overlaps stop correct answers flapping between pass and fail. |
| Grounding parser normalization | Strips `On/Aboard/Near` observer prefixes, normalizes Unicode superscripts/exponents/braces/spaces, unit exponents (`m/s^2`, `s^-1`), chemical formulas (`CO2`, `H2O`, etc.), and mission name separators (`src/shared/grounding.ts`, `evals/checks.py`) | Eliminates false ungrounded-number alerts on valid scientific notation, chemical formulas, and spaced spacecraft/mission names. |
| Trap refusal grade floor | `trap-*` questions exempt from the Flesch-Kincaid minimum-grade floor (`evals/checks.py`) | Honest short refusals naturally score below the tier FK floor while still being checked against the tier ceiling, grounding, slop, and sentence length. |

## Feature: first-person views, telescope, stars, spacecraft, galaxies

| Request | Built | Why |
| --- | --- | --- |
| "See Earth from other planets" | First-person POV standing on any world, true scale only, with a target Earth tracking telescope | Earth is a point from every other planet; only magnification shows its disc. Enlarging it would break "physically accurate". |
| Where you stand | Twilight side: target up to 25 deg high, but never more than half its angle from the Sun, so the Sun stays set | A target 22 deg from the Sun cannot be 25 deg up with the Sun below the horizon (caught by a test). The standing point is fixed to the planet, so the sky turns as it rotates. |
| Realistic zoom | Optics presets 60 deg (eye) to 0.06 deg (1000x), continuous wheel zoom; limiting magnitude = 6.5 + 5 log10(magnification) | Bigger telescopes gather more light; the readout says when a target is too faint or still a point. |
| Brightness of planets | Lambert-sphere phase law with NASA geometric albedos | Within 0.4 mag of astronomy-engine for gibbous Venus, ~1 mag for thin crescents (documented in tests). |
| Unresolved planets | Drawn as points sized by apparent magnitude, fading out as the disc resolves | Earth from Mars is a magnitude -2 "star"; at 1000x the textured disc takes over. |
| "Land on stars" | Stand 0.05-40 AU from 8 real stars (per-star distance outside the photosphere); whole HYG sky recomputed from there | Stars have no surface. Apparent magnitudes come from absolute magnitude and the new distance. |
| Star catalog | Grew from 5k to 25k stars (mag 7.5) + the Sun + named vantage stars; ~930 KB | Telescopes need fainter stars, and the Sun must exist as a star when viewed from elsewhere. |
| Spaceships | Voyager 1 and 2, New Horizons, JWST, Parker Solar Probe from JPL Horizons; ride-along first person; outside view with NASA 3D models | Real ships keep the factual grounding. |
| Spacecraft models | NASA 3D Resources GLBs (Voyager shared by both probes 0.27 MB, Parker 0.42 MB, JWST variant B 0.96 MB), scaled to real size and oriented by real attitude (pointAxis in config), lit only by the Sun | JWST variant A is 4.5 MB for little visible gain. New Horizons has only 3D-print STL parts, no assembled model: it stays a marker. Attitude axes were read from model geometry and checked visually for JWST and Parker; Voyager's dish axis is inferred from geometry. |
| Near plane | Pulled in to 0.1% of the camera distance in orbital views | A 3 m probe at true scale is ~3e-9 scene units; the log depth buffer keeps depth precision. |
| Galaxies | Procedural Milky Way band in the sky; Local Group level (Milky Way, LMC, SMC, M31, M33) at real directions, distances, inclinations | A procedural band is aligned exactly by the galactic frame; a texture would need its own projection check. Discs are representational sprites, not images. |
| Orbit lines | Hidden in first person | They are a map overlay and streak across the sky when your own orbit passes through the camera. |

## Feature: eye-level first person

| Request | Built | Why |
| --- | --- | --- |
| "Actual first-person feel" | Eye height 1.8 m on a camera-centred terrain patch (metres) that reaches past the true horizon; WASD / arrows walk, Shift runs | The old camera floated 0.2% of a radius up (12.7 km on Earth). |
| Precision at eye level | The world is shifted so the eye is at (0,0,0); terrain lives in metres scaled to scene units | Metres next to millions of km in one float32 scene only works camera-relative. |
| Terrain | Value noise with an integer hash, generated as both TS and GLSL from the same octave list | ract(sin()) hashes differ between CPU float64 and GPU float32; the CPU must know the exact ground height to keep the eye 1.8 m above it. Never below the reference sphere, so the faceted planet mesh can't poke through. Coloured from the planet's own texture at your position. |
| Sky | Single-scattering Rayleigh + Mie sky, ray-marched per pixel (12 x 6 samples) for Earth, Mars, Venus; additive over the stars | Earth blue with red sunsets; Mars butterscotch with a blue sunset (forward-scattering dust tint); Venus orange. Mars/Venus coefficients are approximations tuned to rover/lander imagery, logged in config. Airless worlds keep a black sky. |
| Where you stand | Twilight: Sun 6 deg below the horizon, target as high as that allows (max 40 deg) | Stars, planets and Earth are only visible after sunset; at -19 deg the sky was simply black. |
| Glare | Stars fade with sun elevation (60% even on airless worlds in daylight); planets fade less; Sun glare sprite | Matches why Apollo photos show no stars. A sprite avoids a post-processing dependency. |
| Earth showcase | "Earthrise from the Moon" shortcut (Earth 12 deg up near the limb, true 2 deg disc, real phase) + earthshine on the ground scaled by Earth's phase and apparent size | Earthshine is real and only meaningful from the Moon. |
| Optics feel | Round eyepiece frame below 10 deg field of view | Signals binoculars/telescope view. |

## Feature: sky labels and zoom quality

| Request | Built | Why |
| --- | --- | --- |
| Names of other planets and stars in first person | Every other world is labelled (beside its disc once resolved); 148 named stars (mag <= 3 from Earth) are labelled when brighter than mag 2.0 from where you stand, hidden by ground and daylight; "Sky labels" toggle | Star brightness is recomputed per vantage, so the labelled set changes between Earth, Alpha Centauri or Betelgeuse. Close neighbours (Earth/Moon from Mars) stack instead of overprinting. |
| Best zoom quality | 8K Solar System Scope maps (4K Venus; Uranus/Neptune have only 2K) stream in once a disc is over 480 px radius, freed below 220 px; 256-segment spheres at that size; anisotropic filtering at the GPU maximum | One 8K map is ~180 MB of GPU memory with mipmaps, so they are loaded on demand and disposed after. The 2K map stays on screen until the 8K one is ready (or if it fails). Skipped on GPUs without 8192 px textures. |
| Where the 8K files live | public/textures/hires/ (64 MB), gitignored, fetched by `npm run data:textures` | Keeps 64 MB of binaries out of git history; Cloudflare Pages still serves them (each file < 25 MB). |

## Feature: responsive shell, share, sky events, identify, light-time, exoplanets

Decided with the developer ("use defaults"): five features plus the Pale Blue Dot moment, phone-first
controls, illustrative exoplanet surfaces labelled as such, identify facts recomputed on the server.

| Request | Built | Why |
| --- | --- | --- |
| Look best on phones, tablets and laptops | Below 640 px the details panel is a collapsible bottom sheet; the top bar keeps two rows (the FDE inspector is laptop-only); 44 px touch targets on coarse pointers; pinch to zoom, tap to identify, on-screen walk pad; safe-area insets. Phones cap device pixel ratio at 1.5, use 8 x 4 sky samples and 4K instead of 8K maps | Checked at 375, 768 and 1440 px with no horizontal scroll. 4K maps are made locally by `scripts/make-mobile-textures.ps1` (gitignored) because the texture source publishes no 4K set. |
| Share a view | Link in the URL hash (view, body, vantage, place, target, zoom, date, rate), validated field by field; Photo button saves a PNG postcard with sky labels and a factual caption | A bad id drops only that field; a first-person link with an unknown vantage falls back to orbital. The caption wraps to the frame width so phone postcards stay readable. |
| Sky events | Explore panel: next lunar and solar eclipses, Mercury/Venus transits and Mars opposition from astronomy-engine searches, each opening the right place and time; the lunar eclipse is seen from the Moon with Earth's red ring | Eclipse dimming uses the real disc overlap of every body in front of the Sun, so the ground, sky and stars darken together. |
| Moments | Earthrise, blue Martian sunset, Pale Blue Dot from Voyager 1 (1990-02-14), the Sun from Alpha Centauri, Betelgeuse, JWST looking home | Pale Blue Dot: Earth is 1.4 degrees from the Sun as seen from 40 AU, which the blurb states instead of the popular "3 degrees". |
| What am I looking at? | Tap any body, spacecraft or named star in first person: distance, light time, magnitude, size, phase, temperature estimate. "Explain" asks the guide with those facts | The server recomputes the facts from ids and date (`src/shared/identify.ts`, shared by client and Function); the model only sees verified numbers. Cache key adds observer, target and date-hour. Evals check identify answers against the injected facts. |
| Light-time postcards | When light took years, the card says which year it left and the dated Earth event nearest that year (26 sourced events, `config/light-echoes.json`); from a star or exoplanet, which year of Earth you are seeing | Years are rounded to the precision the distance supports (decade beyond 100 ly). No event is claimed further than max(5 years, 20 % of the light time) from that year. Event names are verified text, so digits in "SN 1054" are not graded as numbers. |
| Exoplanet landings | Proxima Centauri b and TRAPPIST-1e: stand on the ground under the host star at its true size (1.55 and 2.17 degrees), with the Sun as a magnitude 0.4 / 5.3 star; panel shows archive facts | Values and the exact TAP query are in `config/exoplanets.json` (NASA Exoplanet Archive, pscomppars). Proxima b's mass is a minimum and its radius a model estimate, and the panel says so. Ground colour and atmosphere are labelled "Illustrative" in the panel and on the postcard. The host position comes from RA/Dec/distance, not HYG (TRAPPIST-1 is too faint for it); a test checks Proxima against HYG to 0.01 pc. Orbital phase and standing spot are chosen so the Sun is above the horizon; tidal lock is assumed. |

## Precision strategy

- Floating origin: the world group is translated by `-focus`, so the focused body is always at (0,0,0).
- Logarithmic depth buffer, near 1e-6, far 1e7 scene units. All custom shaders include the `logdepthbuf` chunks.
- True scale uses 1 unit = 1,000,000 km. Earth radius = 0.0064 units, Neptune at ~4,500 units.

## Known limits

- **Terrain is generic.** Rolling noise with stones, coloured per world; no real elevation data (MOLA, LOLA) and no craters yet. The terrain frame stays tangent at the entry point, fine for a few km of walking.
- **Sky cost.** The scattering sky is the heaviest shader (12 x 6 samples per pixel); check FPS on low-end GPUs.

- **Spacecraft coverage is windowed.** Voyagers 2000-2036, New Horizons 2006-2036, JWST 2022-2030, Parker 2024-2026 (`config/spacecraft.json`); outside it the craft is hidden and disabled in the picker. Re-run `npm run data:spacecraft` to widen.
- **Star vantage sky is incomplete for distant stars.** The catalog holds stars down to magnitude 7.5 as seen from Earth; from Betelgeuse or Rigel, stars that are bright there but faint here are missing.
- The AI guide grounds on the selected body, or on identify facts (bodies, named stars, spacecraft). Galaxies have no grounding data yet.
- **Exoplanets are static.** No orbital motion, and the other TRAPPIST-1 planets are not drawn in the sky.
- **Touch is emulated only.** Pinch, tap-to-identify and the walk pad were tested with mouse events in a phone-size viewport, not on a real device.

- **KTX2 textures not done.** Needs `toktx` installed, then a conversion script and `KTX2Loader` in `CelestialBodyMesh`.
- **Edge cache needs a custom domain.** Cloudflare's Cache API is a no-op on `*.pages.dev`; answers still stream, they just are not cached.
- **No rate limiting on `/api/ask`.** Question length is capped; add Cloudflare rate-limiting rules before sharing the URL widely.
- Orbit chord sag at true scale: ~1 Earth radius near Earth with 360 samples. Adaptive sampling near the focus body would fix it.
- The 60 FPS gate is not measured (agent browser pane was hidden). Use the FDE inspector's FPS row or Chrome DevTools frame stats.
- `three` vendor chunk is ~324 KB gzipped. Trimming drei imports is the next win.
- Shader edits need a full page reload in dev: R3F does not recompile a material when only the shader string changes.
