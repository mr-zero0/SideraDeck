# SideraDeck

**Stand anywhere in the real sky.** SideraDeck is a 3D space explorer that runs in the browser. Land on
Mars, ride along with Voyager 1, park beside Betelgeuse or stand on the exoplanet TRAPPIST-1e, and see
the sky as it would really look from there: planets, stars and spacecraft at their true positions,
sizes and brightness for any date. An AI guide explains what you see at your reading level, and every
number it gives is checked against NASA data.

**Live app:** [sideradeck.pages.dev](https://sideradeck.pages.dev)

![SideraDeck walkthrough teaser](docs/media/teaser.gif)

**[Watch the full walkthrough (MP4, 2½ minutes, captioned, no sound)](docs/media/walkthrough.mp4)**:
Mars and Earth through a telescope, tap-to-identify, Earth over the Moon, Betelgeuse, TRAPPIST-1e,
the AI guide, a postcard and the phone layout.

---

## What you can do

| | |
| --- | --- |
| **Look back at Earth** | Stand on Mars or the Moon and find Earth in the sky. Zoom from naked eye to observatory telescope; sizes are true to scale. |
| **Tap to identify** | Tap any planet, spacecraft or bright star. You get its distance, brightness and light-travel time, computed live. |
| **Visit other stars** | Park near 8 real stars, from Alpha Centauri to Betelgeuse, and see our Sun as one star among many. |
| **Land on exoplanets** | Stand on Proxima Centauri b or TRAPPIST-1e under a red sun at its real size. |
| **See light-time** | From a distant star, Earth looks as it did centuries ago. The panel names what was happening on Earth when that light left. |
| **Ride with spacecraft** | Voyager 1 and 2, New Horizons, JWST, Parker Solar Probe, with NASA 3D models. Recreate the Pale Blue Dot photo. |
| **Ask the AI guide** | Four reading levels, ages 5 to adult. Answers stream in and suggest follow-up questions. |
| **Share it** | Every view is a link. Photo saves a postcard with the place, date and data credits. |

It works on phones, tablets and laptops.

## Try these views

Open [sideradeck.pages.dev](https://sideradeck.pages.dev/) (or run locally via [Run](#run) at
`http://localhost:5173/`) followed by one of these:

| View | Add to the URL |
| --- | --- |
| Earth from Mars | `#v=vantage&b=mars&vk=body&vid=mars&t=earth&f=60&d=2026-11-25T10:30:00.000Z&r=1` |
| Full Earth over the Moon | `#v=vantage&b=moon&vk=body&vid=moon&el=12&t=earth&f=8&d=2026-12-09T00:52:00.000Z&r=1` |
| Pale Blue Dot, 14 Feb 1990 | `#v=vantage&b=earth&vk=craft&vid=voyager-1&t=earth&f=0.4&d=1990-02-14T04:48:00.000Z&r=0` |
| Beside Betelgeuse | `#v=vantage&b=sun&vk=star&vid=betelgeuse&t=vantage-star&f=60&r=1` |
| On TRAPPIST-1e | `#v=vantage&b=sun&vk=exoplanet&vid=trappist-1e&t=vantage-star&f=60&r=1` |

The **Explore** button opens these and more as one-click "Moments", plus upcoming eclipses and oppositions.

## How to use it

1. **Pick a world** from the bar at the bottom. The left panel shows its NASA facts.
2. **Switch to First person.** Choose where to stand under *Go to*: a planet, a star, a spacecraft or an exoplanet.
3. **Look around.** Drag to turn, scroll or pinch to zoom, pick *Optics* to change magnification. Walk with WASD, or the walk pad on a phone.
4. **Tap something in the sky** to identify it, or open the **AI guide** and ask a question.

## What is real and what is illustrative

- **Real:** planet and Moon positions for any date from 1900 to 2100, rotation, lighting and phases.
  Star positions, colours and brightness. Spacecraft trajectories. Exoplanet orbits, star sizes and
  distances. Every number in the panels.
- **Illustrative:** the ground and sky on exoplanets. Nobody has seen those surfaces. The app labels
  them "Illustrative" on screen and on postcards.
- **Navigable scale** (the default in orbit view) shrinks distances so planets fit on screen. *True
  scale* and every first-person view use real distances.

---

## How it works

```mermaid
flowchart LR
  subgraph browser["Browser"]
    UI["React UI + Zustand store"] --> R3F["React Three Fiber scene"]
    R3F --> Eph["astronomy-engine ephemerides"]
    R3F --> Stars["HYG catalog worker"]
    UI -->|"/api/ask (SSE)"| Fn
  end
  subgraph edge["Cloudflare Pages Functions"]
    Fn["ask.ts"] --> Facts["Server-computed facts: registry + ephemerides"]
    Fn --> Chain{"Failover chain"}
    Chain --> Groq
    Chain --> Gemini
    Chain --> WAI["Workers AI"]
    Fn --> Cache[("Edge cache")]
    Nasa["nasa.ts proxy"] --> NASAAPI["api.nasa.gov"]
  end
  Configs["Zod-validated JSON configs"] --> UI
  Configs --> Fn
```

- **Rendering:** React Three Fiber with a floating origin and a logarithmic depth buffer, so the
  same scene can hold a 1.8 m eye height and a 40 AU distance. Skies use a ray-marched Rayleigh and Mie
  scattering shader.
- **Accuracy:** positions and rotation come from `astronomy-engine`. Planet facts come from NASA
  fact sheets. Stars come from the HYG catalog (24,943 stars). Exoplanets come from the NASA Exoplanet
  Archive. Spacecraft paths come from JPL Horizons.
- **AI grounding:** the server looks up the facts itself; it never trusts numbers sent by the client.
  It injects them into the prompt and checks every number in the answer against them within 0.5 %. The
  model explains; it is never the source of a number.
- **Zero hardcoding:** bodies, prompts, providers, models and limits all live in Zod-validated config
  files and env vars. **$0 to run:** every service is on a free tier.

## Features (full list)

- **Engine:** day/night terminator with Earth city lights, cloud layer, Fresnel atmospheres, Saturn's
  rings with planet shadow, 24,943 HYG stars in true B-V colour, floating origin + log depth buffer.
- **Scale modes:** navigable (compressed) and true scale, with screen-space markers so sub-pixel bodies stay clickable.
- **Camera POVs:** orbital, surface (standing on the terminator under a tinted sky), and scale jump
  (planetary system, Solar System, Milky Way context with stars at their real 3D positions).
- **First person + telescope:** stand on any world, park near 8 real stars (Alpha Centauri to Betelgeuse),
  or ride along with Voyager 1/2, New Horizons, JWST or Parker Solar Probe. Click a spacecraft marker to
  orbit its NASA 3D model at real size and attitude (JWST sunshield and Parker heat shield face the Sun).
  Drag to look, scroll to zoom from naked eye to 1000x. "Point at" tracks a target; the readout gives
  distance, apparent size, magnitude, phase and when the disc becomes resolvable. Earth from Mars is a
  magnitude -2 point that shows its phase at 1000x; from Alpha Centauri the Sun is a magnitude 0.4 star.
- **Eye level:** stand 1.8 m above real-looking ground that reaches the true horizon, walk with WASD,
  under a physically scattered sky (blue Earth, blue Martian sunset, orange Venus). One click takes you to
  Earthrise from the Moon, with earthshine on the regolith.
- **Sky labels + zoom quality:** in first person every planet and the bright stars are named (toggleable);
  zooming in streams 8K surface maps for sharp telescope views.
- **Exoplanet landings:** stand on Proxima Centauri b or TRAPPIST-1e under a red sun at its true size,
  with our Sun as one star among many. Measured values from the NASA Exoplanet Archive; the ground and
  sky are illustrative and labelled so.
- **What am I looking at?** Tap anything in the sky for distance, light time, brightness and phase,
  computed live; "Explain" grounds the AI guide on exactly those numbers (recomputed on the server).
- **Light-time postcards:** for distant stars, the year their light left and what was happening on
  Earth then (26 dated, sourced events). From Betelgeuse you see Earth as it was around 1530.
- **Sky events and moments:** next eclipses, transits and oppositions open at the right place and time
  (a total lunar eclipse seen from the Moon shows Earth's red ring); Earthrise, Pale Blue Dot and more.
- **Share:** every view is a link; Photo saves a PNG postcard with labels and a factual caption.
- **Any screen:** bottom-sheet panels, pinch zoom, tap to identify and a walk pad on phones; lighter
  graphics on small devices; laid out for 375 px phones up to wide laptops.
- **Galaxies:** Milky Way band across the sky; Local Group level with the Magellanic Clouds, Andromeda
  and Triangulum at their real directions and distances.
- **Time:** play/pause, -30 to +30 days per second, jump to any date, live distance and light-time readouts.
- **AI guide:** SSE streaming, Groq -> Gemini -> Workers AI failover, edge cache, 4 age tiers,
  3 follow-up chips per answer, zero-token static overviews for every body x tier.
- **FDE inspector:** FPS, draw calls, active provider, edge and browser TTFT, cache status,
  failover trace and the exact JSON injected into the prompt.
- **Offline:** service worker caches textures, the star catalog and the app shell.

## Run

```powershell
npm install
npm run data:textures   # 2K planet textures (~6 MB) + 8K zoom textures (64 MB, gitignored)
npm run data:stars      # HYG catalog (34 MB, cached in .cache/) -> public/data/hyg_stars.json
npm run data:spacecraft # JPL Horizons trajectories -> public/data/spacecraft.json
npm run data:models     # NASA 3D Resources GLBs (~1.7 MB) -> public/models
.\scripts\make-mobile-textures.ps1  # optional: 4K copies of the 8K maps for phones (Windows; gitignored)
npm run dev             # http://localhost:5173
```

### With the AI guide and NASA gallery

Copy `.dev.vars.example` to `.dev.vars`, add your free Groq / Gemini / NASA keys, sign in once with `npx wrangler login` (for the Workers AI binding), and launch Vite + Wrangler with one command:

```powershell
Copy-Item .dev.vars.example .dev.vars
npx wrangler login
node scripts/dev.mjs                           # builds if dist/ is missing, starts :8788 + :5173
```

Optional launcher flags: `--build` (rebuild `dist` first), `--host` (LAN preview), `--no-ai` (skip `--ai` binding), `--no-open`.

To run the two processes manually:

```powershell
npm install-scripts approve workerd esbuild   # only on npm 11+ if wrangler's binary download is blocked
npm rebuild workerd esbuild
npm run build
npm run dev:api                                # functions on :8788; Vite proxies /api there
```

`wrangler.toml` binds Workers AI as `AI`, so run `npx wrangler login` once before starting `npm run dev:api` (or `npm run dev:api:ai`). The Explorer tier (ages 5-8) never uses Gemini, so it needs Groq or Workers AI.

## Verify

```powershell
npm run typecheck      # app + functions, strict
npm run lint
npm test               # Vitest (168 tests across 20 files): math, schemas, grounding, SSE, failover, /api/ask
npm run build
python -m pip install -r evals/requirements.txt
python -m pytest evals -q                      # 15 eval harness checks
python evals/run_evals.py --static            # score the 40 shipped overviews
python evals/run_evals.py --live --delay 7.0  # score 37 live answers (needs dev:api + keys, EVAL_MODE=1)
```

## Eval results

Latest live run ([`evals/report.md`](evals/report.md), generated 2026-12-04 06:13 UTC), 37 questions
across all tiers including trap questions and identify cases grounded on server-computed facts:

| Metric | Value |
| --- | --- |
| Cases | 37 |
| Pass rate | 97.3% (gate 95%) |
| Numeric hallucination rate | 0.0% |
| Reading-grade compliance | 97.3% |
| Slop / emoji hits | 0 |
| Sentence-length violations | 0 |
| TTFT p50 / p95 | 3103 ms / 8396 ms |
| Failover | PASS: groq off -> workers-ai |

| Tier | Pass rate | Mean Flesch-Kincaid grade | Target |
| --- | --- | --- | --- |
| Explorer (5-8) | 88.9% | 1.1 | 0-3.5 |
| Cadet (9-13) | 100.0% | 4.8 | 3-7.5 |
| Scholar (14-18) | 100.0% | 9.0 | 7-12.5 |
| Astrophysicist (18+) | 100.0% | 13.9 | 11-20 |

The single live miss was `id-sun-from-trappist-1e` (FK grade -0.8, just below the 0-3.5 Explorer band).

Static baseline (`python evals/run_evals.py --static`), 40 shipped overviews = 10 bodies x 4 tiers:

| Metric | Value |
| --- | --- |
| Pass rate | 100% (gate 95%) |
| Numeric hallucination rate | 0% |
| Reading-grade compliance | 100% |
| Slop / emoji hits | 0 |

| Tier | Mean Flesch-Kincaid grade | Target |
| --- | --- | --- |
| Explorer (5-8) | 1.8 | 0-3.5 |
| Cadet (9-13) | 5.5 | 3-7.5 |
| Scholar (14-18) | 8.8 | 7-12.5 |
| Astrophysicist (18+) | 13.2 | 11-20 |

### Annotated request trace

What the FDE inspector shows for one question, as produced by the `/api/ask` integration test
(`functions/api/ask.test.ts`), where Groq is rate-limited:

```text
POST /api/ask {"question":"How cold is Mars?","selectedBodyId":"mars","ageTierId":"cadet"}
event: meta   provider=gemini cache=miss
              attempts: workers-ai SKIP (not configured)   <- unconfigured providers are reported, not hidden
                        groq       FAIL (HTTP 429)          <- primary rate-limited
                        gemini     OK                       <- first token inside LLM_TTFT_TIMEOUT_MS
              injected: {"name":"Mars","meanTemperatureC":-65,...}   <- registry values, not client input
event: token  "Mars has a mean temperature of "
event: token  "-65 °C."                                     <- -65 is in the injected data: grounded
event: done   followups=["Why?","How?","When?"]             <- parsed from the FOLLOWUPS: block
(second identical question)  event: meta cache=hit          <- served from the edge cache, no provider call
```

## Re-record the walkthrough

`scripts/record-walkthrough.mjs` drives the app in a real Chrome window (GPU, not software
rendering), records each scene with captions, and builds `docs/media/walkthrough.mp4` and
`teaser.gif`. Scenes fail and retry rather than keep a take with an AI error, a grounding refusal or a
banned phrase.

```powershell
.\.venv\Scripts\python.exe -m pip install imageio-ffmpeg   # ffmpeg, into .venv only
npm install --no-save playwright-core                       # drives your installed Chrome
npm run dev                                                 # terminal 1
npm run dev:api                                             # terminal 2, needed for the guide scene
node scripts/record-walkthrough.mjs                         # every scene, then assemble
node scripts/record-walkthrough.mjs guide                   # or re-record one scene
node scripts/record-walkthrough.mjs assemble                # rebuild the MP4 and GIF from saved clips
```

Clips are kept in `.cache/walkthrough/`. Set `GUIDE_CUT_S` (seconds) to end the guide scene early.

## Deploy (free tier)

Live deployment: [https://sideradeck.pages.dev](https://sideradeck.pages.dev) (`develop` branch).

```powershell
npx wrangler login
npx wrangler pages project create sideradeck --production-branch develop
npx wrangler pages secret put GROQ_API_KEY
npx wrangler pages secret put GEMINI_API_KEY
npx wrangler pages secret put NASA_API_KEY
npm run deploy
```

The `[ai]` binding (`AI`) is declared in `wrangler.toml`, so Workers AI is attached automatically on deploy.

Attach a custom domain to enable edge caching (the Cache API is inactive on `*.pages.dev`).

## Configuration

Nothing about a body, a prompt or a provider is hardcoded. Everything is Zod-validated at startup:

| File | Holds |
| --- | --- |
| `config/celestial-registry.json` | Every body: NASA fact-sheet telemetry, textures, atmosphere, rings, missions |
| `config/scene-config.json` | Scale modes, lighting, camera, POVs, time presets, orbits, starfield |
| `config/ai-config.json` | Age tiers, grade bands, provider exclusions, banned phrases, prompt templates |
| `config/nasa-config.json` | Allow-listed NASA sources and parameters for the proxy |
| `config/star-vantages.json`, `config/spacecraft.json`, `config/galaxies.json` | Stars you can visit, spacecraft windows, Local Group galaxies |
| `config/exoplanets.json` | Landable exoplanets: archive values, query URL, illustrative ground and sky |
| `config/moments.json`, `config/light-echoes.json` | Curated views; dated, sourced Earth events for light-time postcards |
| `config/ui-tokens.css` | Design tokens (Tailwind v4 `@theme`) |
| `wrangler.toml` | Provider order, model IDs, timeouts, cache TTLs, API base URLs |

Decisions and deviations from `SPEC.md` are logged in `docs/DECISIONS.md`.

## Project layout

| Path | Holds |
| --- | --- |
| `src/components/canvas/` | 3D scene: bodies, starfield, skies, terrain, spacecraft, camera rig |
| `src/components/ui/` | HUD panels, AI guide drawer, identify card, share and postcard |
| `src/lib/` | Three.js-free math: ephemerides, optics, light-time, vantage geometry, share links |
| `src/shared/` | Code used by both browser and server: grounding check, identify facts, SSE, failover |
| `functions/` | Cloudflare Pages Functions: `/api/ask` and the NASA proxy |
| `evals/` | Python eval harness: dataset, readability and grounding checks, report |
| `config/` | All Zod-validated configuration |

## Data and attribution

- Planet textures: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0.
- Star catalog: [HYG Database v4.1](https://github.com/astronexus/HYG-Database), CC BY-SA 4.0.
  `public/data/hyg_stars.json` is a derived work and is distributed under CC BY-SA 4.0.
- Spacecraft trajectories: [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/).
- Spacecraft models: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), NASA media usage guidelines.
- Telemetry: [NASA NSSDCA Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/).
- Imagery: NASA Image and Video Library and Astronomy Picture of the Day (via `api.nasa.gov`).
- Exoplanets: [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/), Planetary Systems Composite Parameters.
- Ephemerides and rotation: [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT).
