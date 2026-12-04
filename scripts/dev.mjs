// Single-command local launcher for SideraDeck: builds dist/ if missing, starts the Pages
// Functions API (:8788) and Vite dev server (:5173), opens the browser, and cleans up both on exit.
//
//   node scripts/dev.mjs            build if needed, start dev:api:ai + dev, open http://localhost:5173/
//   node scripts/dev.mjs --host     also expose Vite on LAN (--host) for phone testing
//   node scripts/dev.mjs --no-ai    use `npm run dev:api` (Groq + Gemini only, no Workers AI binding)
//   node scripts/dev.mjs --build    force `npm run build` before starting
//   node scripts/dev.mjs --no-open  do not auto-open the browser
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createConnection } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const API_PORT = 8788
const WEB_PORT = 5173
const READY_TIMEOUT_MS = 60_000
const POLL_MS = 250

const flags = new Set(process.argv.slice(2))
if (flags.has('--help') || flags.has('-h')) {
  console.log(
    [
      'Usage: node scripts/dev.mjs [options]',
      '',
      'Options:',
      '  --build    Rebuild dist/ before starting the API server',
      '  --host     Expose Vite on LAN (--host) for phone testing',
      '  --no-ai    Run `npm run dev:api` instead of `npm run dev:api:ai`',
      '  --no-open  Do not open http://localhost:5173/ automatically',
    ].join('\n'),
  )
  process.exit(0)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function probeHost(host, port) {
  return new Promise((resolve) => {
    const sock = createConnection({ host, port })
    sock.once('connect', () => {
      sock.destroy()
      resolve(true)
    })
    sock.once('error', () => {
      sock.destroy()
      resolve(false)
    })
  })
}

async function isPortOpen(port) {
  return (await probeHost('127.0.0.1', port)) || (await probeHost('::1', port))
}

async function waitForPort(port, label, isAlive) {
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (!isAlive()) throw new Error(`${label} exited before listening on :${port}`)
    if (await isPortOpen(port)) return
    await sleep(POLL_MS)
  }
  throw new Error(`Timed out waiting for ${label} on :${port}`)
}

function prefixPipe(stream, tag, out) {
  let buf = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    buf += chunk
    const lines = buf.split(/\r?\n/)
    buf = lines.pop() ?? ''
    for (const line of lines) out.write(`[${tag}] ${line}\n`)
  })
  stream.on('end', () => {
    if (buf) out.write(`[${tag}] ${buf}\n`)
  })
}

function killTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
  }
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref()
}

function runNpm(npmArgs, opts) {
  return process.platform === 'win32'
    ? spawn('cmd', ['/d', '/s', '/c', 'npm', ...npmArgs], opts)
    : spawn('npm', npmArgs, opts)
}

if (flags.has('--build') || !existsSync(join(ROOT, 'dist', 'index.html'))) {
  console.log('[build] Building dist/ ...')
  const build =
    process.platform === 'win32'
      ? spawnSync('cmd', ['/d', '/s', '/c', 'npm', 'run', 'build'], { cwd: ROOT, stdio: 'inherit' })
      : spawnSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' })
  if (build.status !== 0) process.exit(build.status ?? 1)
}

if (await isPortOpen(API_PORT)) {
  console.error(`[api] Port ${API_PORT} is already in use. Stop the existing server first.`)
  process.exit(1)
}
if (await isPortOpen(WEB_PORT)) {
  console.error(`[web] Port ${WEB_PORT} is already in use. Stop the existing server first.`)
  process.exit(1)
}

const children = new Set()
let shuttingDown = false
const shutdown = (code = 0) => {
  if (shuttingDown) return
  shuttingDown = true
  for (const c of children) killTree(c)
  process.exit(code)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

function launch(tag, npmArgs) {
  const child = runNpm(npmArgs, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  if (child.stdout) prefixPipe(child.stdout, tag, process.stdout)
  if (child.stderr) prefixPipe(child.stderr, tag, process.stderr)
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[${tag}] Exited with code ${code ?? 1}`)
      shutdown(code ?? 1)
    }
  })
  return child
}

try {
  const apiScript = flags.has('--no-ai') ? 'dev:api' : 'dev:api:ai'
  console.log(`[api] Starting npm run ${apiScript} on :${API_PORT} ...`)
  const api = launch('api', ['run', apiScript])
  await waitForPort(API_PORT, 'API server', () => api.exitCode === null && api.signalCode === null)

  const webArgs = flags.has('--host') ? ['run', 'dev', '--', '--host'] : ['run', 'dev']
  console.log(`[web] Starting npm ${webArgs.join(' ')} on :${WEB_PORT} ...`)
  const web = launch('web', webArgs)
  await waitForPort(WEB_PORT, 'Vite dev server', () => web.exitCode === null && web.signalCode === null)

  const url = `http://localhost:${WEB_PORT}/`
  console.log(`\nSideraDeck ready at ${url} (API proxy -> 127.0.0.1:${API_PORT}). Press Ctrl+C to stop.\n`)
  if (!flags.has('--no-open')) openBrowser(url)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  shutdown(1)
}
