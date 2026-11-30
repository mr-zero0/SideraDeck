/* global window, document, location, FileReader */
// Records the README walkthrough scene by scene, then assembles docs/media/walkthrough.mp4 and teaser.gif.
//
//   node scripts/record-walkthrough.mjs                 record every scene, then assemble
//   node scripts/record-walkthrough.mjs guide phone     re-record only these scenes
//   node scripts/record-walkthrough.mjs assemble        rebuild the MP4 and GIF from recorded clips
//
// Needs: `npm run dev` on :5173, `npm run dev:api` on :8788 (guide scene), Google Chrome, and
// playwright-core (PW_CORE=<path to playwright-core>, or installed) plus ffmpeg (FFMPEG=<exe>, or
// `pip install imageio-ffmpeg` into .venv). Frames come from the Chrome DevTools screencast in a
// headed window, so WebGL runs on the real GPU. Clips and frames live in .cache/walkthrough/.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, '.cache', 'walkthrough')
const MEDIA = path.join(ROOT, 'docs', 'media')
const BASE = process.env.BASE || 'http://localhost:5173/'
const FPS = 30
const W = 1280
const H = 720
const BG = '0x05070c'
// Scenes in final order. The guide clip is cut before the second tier when GUIDE_CUT_S is set.
const ORDER = ['intro', 'solar', 'mars', 'identify', 'earthrise', 'betelgeuse', 'exoplanet', 'guide', 'postcard', 'phone', 'outro']
// [scene, start s, length s] for the GIF teaser.
const TEASER = [['intro', 4.5, 4], ['exoplanet', 7, 5], ['earthrise', 3.5, 4]]

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG
  const py = path.join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  return execFileSync(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim()
}
const FFMPEG = findFfmpeg()
const ffmpeg = (args) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })

// Overlay: caption bar, title card, cursor dot (screencast has no pointer), image viewer. Survives hash changes.
const OVERLAY = `
(() => {
  if (window.__rec) return
  const css = document.createElement('style')
  css.textContent = \`
    #rec-cap{position:fixed;left:50%;top:62px;transform:translateX(-50%);max-width:min(860px,92vw);z-index:99999;
      background:rgba(5,7,12,.88);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:12px 18px;
      font:500 19px/1.4 Inter,system-ui,sans-serif;color:#e8ecf2;text-align:center;opacity:0;transition:opacity .35s;pointer-events:none}
    #rec-cap small{display:block;margin-top:4px;font:400 13px/1.4 'JetBrains Mono',ui-monospace,monospace;color:#9aa4b2;letter-spacing:.02em}
    #rec-card{position:fixed;inset:0;z-index:99998;display:flex;flex-direction:column;align-items:center;justify-content:center;
      background:rgba(5,7,12,.82);color:#e8ecf2;opacity:0;transition:opacity .6s;pointer-events:none;text-align:center;padding:0 8vw}
    #rec-card h1{font:600 46px/1.1 Inter,system-ui,sans-serif;letter-spacing:.2em;text-transform:uppercase;margin:0}
    #rec-card p{font:400 21px/1.5 Inter,system-ui,sans-serif;color:#b8c0cc;margin:18px 0 0;max-width:760px}
    #rec-card code{display:block;margin-top:22px;font:400 14px/1.6 'JetBrains Mono',ui-monospace,monospace;color:#8b95a3}
    #rec-cur{position:fixed;z-index:100000;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;
      background:rgba(255,255,255,.85);box-shadow:0 0 0 2px rgba(5,7,12,.7);pointer-events:none;transition:transform .12s;left:-50px;top:-50px}
    #rec-cur.down{transform:scale(.6)}
    #rec-img{position:fixed;inset:0;z-index:99997;display:flex;align-items:center;justify-content:center;background:rgba(5,7,12,.9);
      opacity:0;transition:opacity .4s;pointer-events:none}
    #rec-img img{max-width:78vw;max-height:72vh;border:1px solid rgba(255,255,255,.2);border-radius:4px}
  \`
  document.head.appendChild(css)
  const mk = (id) => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d }
  const cap = mk('rec-cap'), card = mk('rec-card'), cur = mk('rec-cur'), img = mk('rec-img')
  addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px' }, true)
  addEventListener('mousedown', () => cur.classList.add('down'), true)
  addEventListener('mouseup', () => cur.classList.remove('down'), true)
  window.__rec = {
    cap(text, sub) { cap.innerHTML = text ? text + (sub ? '<small>' + sub + '</small>' : '') : ''; cap.style.opacity = text ? 1 : 0 },
    card(h, p, code) { card.innerHTML = h ? '<h1>' + h + '</h1>' + (p ? '<p>' + p + '</p>' : '') + (code ? '<code>' + code + '</code>' : '') : ''; card.style.opacity = h ? 1 : 0 },
    img(src) { img.innerHTML = src ? '<img src="' + src + '">' : ''; img.style.opacity = src ? 1 : 0 },
    hideCursor() { cur.style.left = '-50px' },
  }
})()`

const overlay = (page) => page.evaluate(OVERLAY)
const cap = (page, t, s) => page.evaluate(([t, s]) => window.__rec.cap(t, s), [t, s])
const card = (page, h, p, c) => page.evaluate(([h, p, c]) => window.__rec.card(h, p, c), [h, p, c])
// Few steps: the app does work on every pointer move, so long move sequences crawl.
const moveTo = (page, x, y, steps = 7) => page.mouse.move(x, y, { steps })

async function clickEl(page, locator, pause = 350) {
  await locator.waitFor({ state: 'visible', timeout: 15000 })
  const b = await locator.boundingBox()
  await moveTo(page, b.x + b.width / 2, b.y + b.height / 2)
  await sleep(pause)
  await page.mouse.down()
  await sleep(90)
  await page.mouse.up()
}
async function drag(page, fromX, fromY, dx, dy, ms = 2500) {
  await moveTo(page, fromX, fromY, 5)
  await page.mouse.down()
  // Time-based so a slow page shortens the step count, not stretches the clip.
  const t0 = Date.now()
  for (;;) {
    const t = Math.min(1, (Date.now() - t0) / ms)
    const e = t * t * (3 - 2 * t)
    await page.mouse.move(fromX + dx * e, fromY + dy * e)
    if (t >= 1) break
    await sleep(16)
  }
  await page.mouse.up()
}
const setHash = (page, hash) => page.evaluate((h) => { location.hash = h }, hash)
async function closePanels(page) {
  for (const name of ['Close explore', 'Close guide', 'Close']) {
    const b = page.getByRole('button', { name, exact: true })
    if (await b.count()) await b.first().click().catch(() => {})
  }
}

// Screencast frames arrive only when the page repaints; each frame is held until the next one.
async function capture(page, id, body) {
  const dir = path.join(OUT, id + '_frames')
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir)
  const cdp = await page.context().newCDPSession(page)
  const frames = []
  let recording = false
  cdp.on('Page.screencastFrame', (f) => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    if (!recording) return
    const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg')
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
    frames.push({ file, ts: f.metadata.timestamp })
  })
  const vp = page.viewportSize()
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: vp.width, maxHeight: vp.height, everyNthFrame: 1 })
  recording = true
  await body()
  const end = Date.now() / 1000
  recording = false
  await cdp.send('Page.stopScreencast')
  await cdp.detach()
  if (frames.length < 2) throw new Error(id + ': no frames captured')
  const lines = []
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].ts : Math.max(end, f.ts + 0.05)
    lines.push(`file '${f.file.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, next - f.ts).toFixed(4)}`)
  })
  lines.push(`file '${frames[frames.length - 1].file.replace(/\\/g, '/')}'`)
  const list = path.join(dir, 'list.txt')
  fs.writeFileSync(list, lines.join('\n'))
  const clip = path.join(OUT, id + '.mp4')
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${BG},setsar=1,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', clip])
  console.log(`${id}: ${frames.length} frames, ${(frames[frames.length - 1].ts - frames[0].ts).toFixed(1)} s`)
}

// Gates: fail the take rather than ship an error, a grounding refusal or banned filler on camera.
const SLOP = ['tapestry', 'testament to', 'in the vast expanse', 'unlock the secrets', 'mind-boggling', 'awe-inspiring', 'delve', 'journey through', 'cosmic dance', 'buckle up']
async function waitAnswer(page, nth) {
  await page.waitForFunction((n) => {
    if (document.querySelector('[role="alert"]')) return true
    const idle = [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Ask')
    return idle && document.querySelectorAll('section p.whitespace-pre-line').length >= n
  }, nth, { timeout: 60000, polling: 250 })
  const alert = page.locator('[role="alert"]')
  if (await alert.count()) throw new Error('AI answer errored: ' + (await alert.first().innerText()))
  const text = (await page.locator('section p.whitespace-pre-line').nth(nth - 1).innerText()).toLowerCase()
  if (text.includes('does not have that figure')) throw new Error('grounding refusal on camera')
  const hit = SLOP.filter((s) => text.includes(s))
  if (hit.length) throw new Error('slop in answer: ' + hit.join(', '))
}

const scenes = {
  async intro(page) {
    await setHash(page, 'v=orbital&b=earth&r=1')
    await sleep(2500)
    await capture(page, 'intro', async () => {
      await card(page, 'SideraDeck', 'Stand anywhere in the real sky. Planets, stars, spacecraft and exoplanets at their true positions, sizes and brightness.')
      await sleep(4200)
      await card(page)
      await sleep(700)
      await cap(page, 'Earth, live: real date, real sunlight', 'Positions from astronomy-engine · textures from Solar System Scope')
      await drag(page, 760, 360, -260, 30, 3200)
      await sleep(900)
    })
  },
  async solar(page) {
    await setHash(page, 'v=orbital&b=earth&r=1')
    await sleep(1500)
    await capture(page, 'solar', async () => {
      await cap(page, 'Pick any world and fly to it.')
      await clickEl(page, page.getByRole('button', { name: 'Mars', exact: true }).last())
      await sleep(4200)
      await cap(page, 'Numbers on the left come from NASA fact sheets.', 'Distance and light time update live with the clock')
      await sleep(3200)
    })
  },
  async mars(page) {
    await setHash(page, 'v=orbital&b=mars&r=1')
    await sleep(1500)
    await capture(page, 'mars', async () => {
      await cap(page, 'The main idea: stand on another world and look back at Earth.')
      await clickEl(page, page.getByRole('button', { name: 'Explore', exact: true }))
      await sleep(900)
      await clickEl(page, page.getByText('Blue sunset on Mars', { exact: true }))
      await sleep(1200)
      await clickEl(page, page.getByRole('button', { name: 'Close explore' }))
      await sleep(2200)
      await cap(page, 'On Mars, first person. The dot labelled Earth is home.', 'Real sky for 25 Nov 2026 · stars from the HYG catalogue')
      await drag(page, 700, 330, -120, 20, 2200)
      await sleep(1200)
      await cap(page, 'Point at Earth, then switch optics. Angular sizes are true to scale.')
      // Dragging releases target tracking; re-lock on Earth before zooming.
      const pointAt = page.locator('h3', { hasText: 'Point at' }).locator('xpath=following-sibling::*[1]')
      await clickEl(page, pointAt.getByRole('button', { name: 'Earth', exact: true }))
      await sleep(1600)
      await clickEl(page, page.getByRole('radio', { name: 'Telescope', exact: true }))
      await sleep(2600)
      await clickEl(page, page.getByRole('radio', { name: 'Observatory', exact: true }))
      await sleep(3000)
      await cap(page, 'Earth and the Moon from Mars, as a large telescope would show them.')
      await sleep(2800)
    })
  },
  async identify(page) {
    await setHash(page, 'v=vantage&b=mars&vk=body&vid=mars&t=earth&f=60&d=2026-11-25T10:30:00.000Z&r=1')
    await sleep(3000)
    await capture(page, 'identify', async () => {
      await cap(page, 'Not sure what you are looking at? Tap it.')
      await sleep(1200)
      const label = page.locator('button.will-change-transform').filter({ hasText: /^Earth$/ }).first()
      const b = await label.boundingBox()
      if (!b) throw new Error('Earth label not on screen')
      // Just left of the label: a tap on the sky, not on the label button.
      await moveTo(page, b.x - 4, b.y + b.height / 2)
      await sleep(400)
      await page.mouse.down()
      await sleep(90)
      await page.mouse.up()
      await page.waitForSelector('[aria-label^="Identified: "]', { timeout: 15000 })
      const who = await page.locator('[aria-label^="Identified: "]').first().getAttribute('aria-label')
      if (!/earth/i.test(who)) throw new Error('identified the wrong thing: ' + who)
      await cap(page, 'Distance, brightness and light-travel time come from ephemerides, not from the AI.', 'Explain hands them to the guide; the server recomputes them and checks every number')
      await sleep(5200)
    })
  },
  async earthrise(page) {
    await setHash(page, 'v=orbital&b=earth&r=1')
    await sleep(1500)
    await capture(page, 'earthrise', async () => {
      await clickEl(page, page.getByRole('button', { name: 'Explore', exact: true }))
      await sleep(700)
      await clickEl(page, page.getByText('Full Earth over the Moon', { exact: true }))
      await sleep(900)
      await clickEl(page, page.getByRole('button', { name: 'Close explore' }))
      await cap(page, 'One-click moments: full Earth over the Moon, 9 Dec 2026.', 'Earth is 2 degrees wide and lights the ground with earthshine')
      await sleep(3500)
      await drag(page, 640, 420, 90, 0, 2600)
      await sleep(2500)
    })
  },
  async betelgeuse(page) {
    await setHash(page, 'v=vantage&b=sun&vk=star&vid=betelgeuse&t=vantage-star&f=60&r=1')
    await sleep(3500)
    await capture(page, 'betelgeuse', async () => {
      await cap(page, 'Fly to other stars. Betelgeuse, a red supergiant wider than Mars’s orbit.')
      await drag(page, 760, 340, -160, 10, 2400)
      await sleep(1200)
      const echo = page.getByText(/left about/).first()
      if (await echo.count()) await echo.scrollIntoViewIfNeeded().catch(() => {})
      await cap(page, 'Light-time: Earth’s light reaching Betelgeuse today left us centuries ago.', 'The panel names what was happening on Earth when it left')
      await sleep(5200)
    })
  },
  async exoplanet(page) {
    await setHash(page, 'v=vantage&b=mars&vk=body&vid=mars&t=earth&f=60&r=1')
    await sleep(3000)
    await capture(page, 'exoplanet', async () => {
      await cap(page, 'Land on real exoplanets.')
      await clickEl(page, page.getByRole('radio', { name: 'Exoplanets' }))
      await sleep(700)
      await clickEl(page, page.getByRole('button', { name: 'TRAPPIST-1e', exact: true }))
      await sleep(3200)
      await cap(page, 'TRAPPIST-1e: its red dwarf sits low, four times wider than our Sun looks from Earth.', 'Star, orbit and distances: NASA Exoplanet Archive · ground and sky: illustrative')
      await drag(page, 720, 380, 140, -10, 2600)
      await sleep(1500)
      const facts = page.getByText('Illustrative', { exact: true }).first()
      if (await facts.count()) await facts.scrollIntoViewIfNeeded().catch(() => {})
      await cap(page, 'Our Sun is up there too: a 5th-magnitude star, 40 light-years away.')
      await sleep(4200)
    })
  },
  async guide(page) {
    await setHash(page, 'v=orbital&b=mars&r=1')
    await sleep(2500)
    const tier = page.getByRole('combobox').first()
    await tier.selectOption('cadet')
    await capture(page, 'guide', async () => {
      await cap(page, 'Ask the AI guide. Answers match the reader’s age.')
      await clickEl(page, page.getByRole('button', { name: 'AI guide', exact: true }))
      await sleep(600)
      const input = page.locator('#guide-q')
      await clickEl(page, input)
      await input.pressSequentially('How strong is gravity on Mars?', { delay: 55 })
      await sleep(300)
      await page.keyboard.press('Enter')
      await cap(page, 'Cadet, ages 9–13', 'Facts come from NASA data sent with the question; numbers are checked against it')
      await waitAnswer(page, 1)
      await sleep(4000)
      await cap(page, 'Same app, expert tier.')
      await clickEl(page, tier)
      await tier.selectOption('astrophysicist')
      await sleep(600)
      await clickEl(page, input)
      await input.pressSequentially('How does a day on Mars compare with its year?', { delay: 45 })
      await page.keyboard.press('Enter')
      await cap(page, 'Astrophysicist, 18+', 'Streams from Groq, with Gemini and Workers AI as failover')
      await waitAnswer(page, 2)
      await sleep(4500)
    })
    await tier.selectOption('cadet')
  },
  async postcard(page) {
    await setHash(page, 'v=vantage&b=sun&vk=exoplanet&vid=trappist-1e&t=vantage-star&f=60&r=1')
    await sleep(3500)
    await capture(page, 'postcard', async () => {
      await cap(page, 'Save the view as a postcard, or share a link that opens this exact sky.')
      // Take the PNG as the app hands it to the download link; Playwright's download event stalls here.
      await page.evaluate(() => {
        window.__png = null
        const orig = URL.createObjectURL
        URL.createObjectURL = function (b) {
          if (b instanceof Blob && b.type === 'image/png') {
            const r = new FileReader()
            r.onload = () => { window.__png = r.result }
            r.readAsDataURL(b)
          }
          return orig.call(this, b)
        }
      })
      await clickEl(page, page.getByRole('button', { name: 'Photo', exact: true }))
      await page.waitForFunction(() => window.__png, null, { timeout: 30000, polling: 100 })
      await page.evaluate(() => { window.__rec.hideCursor(); window.__rec.img(window.__png) })
      await cap(page, 'The postcard carries the place, the date and the data credits.')
      await sleep(5000)
      await page.evaluate(() => window.__rec.img())
      await sleep(500)
    })
  },
  async outro(page) {
    await setHash(page, 'v=orbital&b=saturn&r=1')
    await sleep(3500)
    await capture(page, 'outro', async () => {
      await cap(page)
      await sleep(1500)
      await card(page, 'SideraDeck', 'Works on phones, tablets and laptops. Free to run: every service is on a free tier.', 'React Three Fiber · TypeScript · Zod configs · Cloudflare Pages Functions · NASA, JPL and HYG data')
      await sleep(5500)
    })
  },
}

// Phone scene: its own touch context, recorded portrait and padded to 1280x720.
async function phone(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.goto(BASE + '#v=vantage&b=sun&vk=exoplanet&vid=trappist-1e&t=vantage-star&f=60&r=1')
  await sleep(9000)
  await overlay(page)
  await page.addStyleTag({ content: '#rec-cap{top:84px;font-size:15px;padding:9px 12px}' })
  await capture(page, 'phone', async () => {
    await cap(page, 'Same app on a phone', 'TRAPPIST-1e, its red sun low on the horizon')
    await sleep(2500)
    await cap(page, 'Panels become bottom sheets', '44 px touch targets, pinch to zoom, a walk pad')
    const sheet = page.getByText(/First person controls/i).first()
    await sheet.tap().catch(() => {})
    await sleep(3000)
    await sheet.tap().catch(() => {})
    await sleep(800)
    await setHash(page, 'v=vantage&b=mars&vk=body&vid=mars&t=earth&f=60&d=2026-11-25T10:30:00.000Z&r=1')
    await cap(page, 'Mars, Earth in the evening sky')
    await sleep(3500)
  })
  await ctx.close()
}

function assemble() {
  const clip = (id) => path.join(OUT, id + '.mp4')
  const missing = ORDER.filter((id) => !fs.existsSync(clip(id)))
  if (missing.length) throw new Error('record these scenes first: ' + missing.join(', '))
  const inputs = ORDER.flatMap((id) => (id === 'guide' && process.env.GUIDE_CUT_S ? ['-t', process.env.GUIDE_CUT_S, '-i', clip(id)] : ['-i', clip(id)]))
  const norm = ORDER.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${BG},setsar=1,format=yuv420p[v${i}];`).join('')
  const cat = ORDER.map((_, i) => `[v${i}]`).join('')
  fs.mkdirSync(MEDIA, { recursive: true })
  ffmpeg([...inputs, '-filter_complex', `${norm}${cat}concat=n=${ORDER.length}:v=1:a=0,fade=t=in:st=0:d=0.6[out]`, '-map', '[out]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(MEDIA, 'walkthrough.mp4')])
  const tIn = TEASER.flatMap(([id, ss, t]) => ['-ss', String(ss), '-t', String(t), '-i', clip(id)])
  const tCat = TEASER.map((_, i) => `[${i}:v]`).join('')
  ffmpeg([...tIn, '-filter_complex', `${tCat}concat=n=${TEASER.length}:v=1:a=0,fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    path.join(MEDIA, 'teaser.gif')])
  for (const f of ['walkthrough.mp4', 'teaser.gif']) console.log(`${f}: ${(fs.statSync(path.join(MEDIA, f)).size / 1e6).toFixed(1)} MB`)
}

async function record(want) {
  const require = createRequire(import.meta.url)
  const { chromium } = require(process.env.PW_CORE || 'playwright-core')
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--ignore-gpu-blocklist', '--window-size=1300,820', '--force-device-scale-factor=1'] })
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage()
  await page.goto(BASE + '#v=orbital&b=earth&r=1')
  await page.waitForLoadState('networkidle').catch(() => {})
  await sleep(8000)
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  console.log('GPU:', gpu)
  if (/swiftshader/i.test(gpu)) throw new Error('software rendering: the clips would stutter')
  await overlay(page)
  await page.evaluate(() => window.__rec.hideCursor())
  const failed = []
  for (const id of Object.keys(scenes)) {
    if (want.length && !want.includes(id)) continue
    for (let attempt = 1; ; attempt++) {
      try {
        await closePanels(page)
        await cap(page)
        await card(page)
        await scenes[id](page)
        break
      } catch (e) {
        console.log(`${id} attempt ${attempt} failed: ${e.message}`)
        if (attempt === 3) { failed.push(id); break }
        // AI takes usually fail on rate limits; give the provider time.
        await sleep(id === 'guide' ? 30000 : 2000)
      }
    }
  }
  if (!want.length || want.includes('phone')) await phone(browser).catch((e) => { console.log('phone failed: ' + e.message); failed.push('phone') })
  await browser.close()
  return failed
}

const args = process.argv.slice(2)
if (args[0] === 'assemble') {
  assemble()
} else {
  const failed = await record(args)
  if (failed.length) {
    console.log('not recorded: ' + failed.join(', '))
    process.exit(1)
  }
  if (!args.length) assemble()
}
