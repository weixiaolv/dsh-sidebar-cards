/**
 * Host half of dsh-sidebar-cards.
 *
 * The product is entirely client-side: the client half takes over the
 * `sidebar.workspaces` slot and renders the two cards. This half exists for one
 * reason — the categories, groups and collapse state must survive a page
 * reload, a port change and a browser switch, so they cannot live in
 * `localStorage` (the renderer's origin is the Host's loopback address, whose
 * port changes between launches).
 *
 * So it serves exactly one route under the `/api` carrier every DSH Host
 * already provides: a tiny JSON read/write over
 * `~/.dsh/sidebar-cards/state.json`. The client reaches it through
 * `ctx.connection.rpc.call`, so authentication, the request envelope and the
 * response envelope stay the Host's own.
 */

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import zlib from 'node:zlib'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const PACKAGE = 'dsh-sidebar-cards'
const ENDPOINT = 'dsh-sidebar-cards/state'
const ROUTE_PATH = `/api/${ENDPOINT}`

// Tests and sandboxes point DSC_STATE_DIR somewhere else, so the real user
// state is never touched by a probe run.
const STATE_DIR = process.env.DSC_STATE_DIR
  ? path.resolve(process.env.DSC_STATE_DIR)
  : path.join(os.homedir(), '.dsh', 'sidebar-cards')
const STATE_FILE = path.join(STATE_DIR, 'state.json')
// UI copy ships as plain JSON beside the package, one file per language.
const run = promisify(execFile)

/**
 * Move one path to the operating system's own trash, so a delete from the card
 * is always recoverable: the macOS Trash, the Windows Recycle Bin, or the
 * freedesktop Trash on Linux. Nothing is ever unlinked in place.
 */
async function trashPath(target) {
  if (process.platform === 'darwin') {
    // Moving inside the user's home keeps the file on the boot volume, where
    // ~/.Trash is the real trash; anything else goes through Finder so the
    // volume's own .Trashes folder is used.
    const home = os.homedir()
    const inHome = target === home || target.startsWith(home + path.sep)
    if (inHome) {
      const bin = path.join(home, '.Trash')
      await fs.mkdir(bin, { recursive: true })
      const base = path.basename(target)
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      let next = path.join(bin, base)
      if (await exists(next)) next = path.join(bin, stamp + '-' + base)
      let suffix = 2
      while (await exists(next)) {
        next = path.join(bin, stamp + '-' + suffix + '-' + base)
        suffix += 1
      }
      try {
        await fs.rename(target, next)
        return next
      } catch (error) {
        if (error && error.code !== 'EXDEV') throw error
      }
    }
    await run('osascript', ['-e', 'tell application "Finder" to delete POSIX file ' + JSON.stringify(target)])
    return target
  }
  if (process.platform === 'win32') {
    const escaped = target.replace(/'/g, "''")
    const script =
      "Add-Type -AssemblyName Microsoft.VisualBasic; " +
      "if (Test-Path -LiteralPath '" + escaped + "' -PathType Container) { " +
      "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('" + escaped + "','OnlyErrorDialogs','SendToRecycleBin') } else { " +
      "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('" + escaped + "','OnlyErrorDialogs','SendToRecycleBin') }"
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])
    return target
  }
  // freedesktop trash: gio honours the spec (and the volume's own trash dir).
  await run('gio', ['trash', '--', target])
  return target
}

async function exists(candidate) {
  try {
    await fs.lstat(candidate)
    return true
  } catch {
    return false
  }
}
const PACKAGE_DIR = path.dirname(fileURLToPath(import.meta.url))
const UI_LOCALE_DIR = path.join(PACKAGE_DIR, 'locale', 'ui')
const UI_LANGUAGES = new Set(['en', 'zh-Hans', 'zh-Hant', 'ja', 'fr', 'de', 'es', 'pt', 'ru'])
const HOST_LOG = path.join(STATE_DIR, 'host.log')

const MAX_BODY_BYTES = 512 * 1024
const MAX_STATE_BYTES = 384 * 1024
const LOG_KEEP_BYTES = 256 * 1024

const BOOT = Math.random().toString(36).slice(2, 8)

/* ------------------------------------------------------------------ helpers */

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

async function logHost(line) {
  try {
    await fs.mkdir(STATE_DIR, { recursive: true })
    const text = `${new Date().toISOString()} [${BOOT}] ${line}\n`
    try {
      const stat = await fs.stat(HOST_LOG)
      if (stat.size > LOG_KEEP_BYTES) await fs.writeFile(HOST_LOG, '')
    } catch {
      /* first line of this install */
    }
    await fs.appendFile(HOST_LOG, text)
  } catch {
    /* a log is a convenience, never a reason to fail a request */
  }
}

function isLoopbackAuthority(authority) {
  if (typeof authority !== 'string' || authority === '') return false
  try {
    const url = new URL(`http://${authority}`)
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return false
    const hostname = url.hostname.replace(/\.$/, '')
    return (
      hostname === 'localhost' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      /^127\.\d+\.\d+\.\d+$/.test(hostname)
    )
  } catch {
    return false
  }
}

/** The desktop's dev-proxy serves the page from a reserved origin. */
function isProxyAuthority(authority) {
  if (typeof authority !== 'string' || authority === '') return false
  const hostname = authority.split(':')[0].toLowerCase()
  return hostname.endsWith('.localhost') || hostname.endsWith('.test') || hostname === '0.0.0.0'
}

function isOwnRequest(request) {
  const host = request.headers.get('host')
  const proxied = isProxyAuthority(host)
  if (!isLoopbackAuthority(host) && !proxied) return false
  if (proxied) return true
  const site = request.headers.get('sec-fetch-site')
  if (site !== null && site !== 'same-origin' && site !== 'none') return false
  const origin = request.headers.get('origin')
  if (origin === null) return true
  try {
    const url = new URL(origin)
    if (url.host === host) return true
    return url.protocol === 'dsh-app:' || url.protocol === 'file:'
  } catch {
    return false
  }
}

function reply(rpcId, result) {
  const value =
    result && result.ok === false
      ? { ...result, error: { ...result.error, details: (result.error && result.error.details) || {} } }
      : result
  return Response.json({ type: 'server-response', rpcId, result: value })
}

function refusal(code, message) {
  return { ok: false, error: { code, message } }
}

/* ------------------------------------------------------------------- state */

function normalizeState(raw) {
  if (!isRecord(raw)) return {}
  // The client owns the schema; the Host only refuses values it could never
  // hand back (non-JSON) and caps the size. A shallow whitelist keeps the file
  // from growing into a dumping ground for unrelated data.
  const out = {}
  const allowed = [
    'version',
    'mode',
    'categories',
    'assign',
    'expanded',
    'visible',
    'archived',
    'workspaceCollapsed',
    'layoutVersion',
    'filesFollow',
    'favorites',
    'favoriteOnly',
    'panelPins',
    'workspaceSort',
    'workspaceSortDir',
    'lang',
    'pluginCollapsed',
    'pluginGroups',
    'pluginAssign',
    'pluginHidden',
    'pluginShowHidden',
    'filesCollapsed',
    'usageCollapsed',
    'usageDays',
    'cardOrder',
    'cardsShow',
    'updatedAt'
  ]
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) out[key] = raw[key]
  }
  return out
}

async function readState() {
  try {
    const text = await fs.readFile(STATE_FILE, 'utf8')
    if (text.length > MAX_STATE_BYTES) return { state: null, exists: false, tooLarge: true }
    const parsed = JSON.parse(text)
    return { state: normalizeState(parsed), exists: isRecord(parsed) }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { state: null, exists: false }
    await logHost(`read failed: ${describeError(error)}`)
    return { state: null, exists: false, error: describeError(error) }
  }
}

async function writeState(raw) {
  if (!isRecord(raw)) return { ok: false, reason: 'state must be a JSON object' }
  const state = normalizeState(raw)
  state.updatedAt = Date.now()
  const text = JSON.stringify(state)
  if (text.length > MAX_STATE_BYTES) return { ok: false, reason: 'state too large' }
  await fs.mkdir(STATE_DIR, { recursive: true })
  const temporary = `${STATE_FILE}.${process.pid}.tmp`
  await fs.writeFile(temporary, text, 'utf8')
  await fs.rename(temporary, STATE_FILE)
  return { ok: true, at: state.updatedAt, bytes: text.length }
}

/* ------------------------------------------------------------------- route */

/* ------------------------------------------------------------- usage stats */

// The Usage card needs token counts by time — peak vs off-peak. DSH's own
// projection only holds a session-lifetime total, so the Host reads the durable
// session logs itself, keeps an incremental cache, and serves the aggregate.
const USAGE_CACHE_FILE = path.join(STATE_DIR, 'usage-cache.json')
const USAGE_CACHE_VERSION = 3
const USAGE_KEEP_DAYS = 40
const USAGE_MAX_DAYS = 365
// The card prices in CNY (DeepSeek's official list). Other UI languages show
// USD, converted from that CNY amount using a live USD/CNY rate fetched here
// and cached on disk; this is display-only, never used in the cost formula.
const USAGE_FX_FILE = path.join(STATE_DIR, 'usage-fx.json')
const USAGE_FX_URL = 'https://open.er-api.com/v6/latest/USD'
const USAGE_FX_FALLBACK = 7.2
const USAGE_FX_TTL = 12 * 3600 * 1000
const USAGE_FX_RETRY = 15 * 60 * 1000
const USAGE_LOCALE_SESSIONS = [
  process.env.DSC_SESSIONS_DIR,
  process.env.DSH_HOME ? path.join(process.env.DSH_HOME, 'sessions') : null,
  path.join(os.homedir(), '.dsh', 'sessions')
].filter(Boolean)
const zstdDecompress = typeof zlib.zstdDecompress === 'function' ? promisify(zlib.zstdDecompress) : null

function usageZeroNumbers() {
  return { uncached: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
}

function usageZeroBucket() {
  return { peak: usageZeroNumbers(), off: usageZeroNumbers() }
}

function usageAddNumbers(target, source) {
  target.uncached += Number(source.uncached) || 0
  target.cacheRead += Number(source.cacheRead) || 0
  target.cacheWrite += Number(source.cacheWrite) || 0
  target.output += Number(source.output) || 0
}

function usageAddBucket(target, source) {
  if (!source || typeof source !== 'object') return
  if (source.peak) usageAddNumbers(target.peak, source.peak)
  if (source.off) usageAddNumbers(target.off, source.off)
}

function usageBucketTotalTokens(bucket) {
  if (!bucket) return 0
  let total = 0
  for (const part of [bucket.peak, bucket.off]) {
    if (!part) continue
    total += Number(part.uncached) || 0
    total += Number(part.cacheRead) || 0
    total += Number(part.cacheWrite) || 0
    total += Number(part.output) || 0
  }
  return total
}

/** Beijing time: Mon-Fri 09:00-12:00 and 14:00-18:00 are peak; everything else
 *  and weekends are off-peak half price. Statutory holidays are not in the
 *  rule (the log has no holiday calendar), so a weekday holiday is counted as
 *  peak — an over-estimate, never an under-estimate. */
function usageTimeIsPeak(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return true
  const local = new Date(ms + 8 * 3600 * 1000)
  const weekday = local.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const hour = local.getUTCHours()
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

function usageTimeKey(ms) {
  // hour bucket in Beijing time, e.g. 2026-12-28T19
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 13)
}

/** Start of the calendar-day window, Beijing time. 1 day means today 00:00 to
 *  now; 7 days means today plus the six previous calendar dates. */
function usageWindowStartKey(days) {
  const local = new Date(Date.now() + 8 * 3600 * 1000)
  local.setUTCDate(local.getUTCDate() - (Math.max(1, days) - 1))
  return local.toISOString().slice(0, 10) + 'T00'
}

function usageEventIntoBucket(bucket, usage, time) {
  if (!bucket || !usage || typeof usage !== 'object') return
  const dest = usageTimeIsPeak(time) ? bucket.peak : bucket.off
  dest.uncached += Number(usage.inputTokens) || 0
  dest.cacheRead += Number(usage.cacheReadTokens) || 0
  dest.cacheWrite += Number(usage.cacheWriteTokens) || 0
  dest.output += Number(usage.outputTokens) || 0
}

let usageCache = null
let usageScan = null
let usageScanPromise = null

async function loadUsageCacheFile() {
  try {
    const raw = JSON.parse(await fs.readFile(USAGE_CACHE_FILE, 'utf8'))
    if (raw && raw.version === USAGE_CACHE_VERSION && raw.sessions && typeof raw.sessions === 'object') {
      return raw
    }
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) await logHost('usage: cache unreadable: ' + describeError(error))
  }
  return { version: USAGE_CACHE_VERSION, updatedAt: 0, sessions: {} }
}

async function ensureUsageCache() {
  if (usageCache === null) usageCache = await loadUsageCacheFile()
  return usageCache
}

async function writeUsageCacheFile(cache) {
  try {
    await fs.mkdir(STATE_DIR, { recursive: true })
    const tmp = USAGE_CACHE_FILE + '.tmp-' + process.pid
    await fs.writeFile(tmp, JSON.stringify(cache), 'utf8')
    await fs.rename(tmp, USAGE_CACHE_FILE)
  } catch (error) {
    await logHost('usage: cache write failed: ' + describeError(error))
  }
}

/** Every `session.v4.jsonl.zstd` below the DSH sessions root. */
async function listUsageFiles() {
  const files = []
  for (const root of USAGE_LOCALE_SESSIONS) {
    let rootStat = null
    try {
      rootStat = await fs.stat(root)
    } catch {
      continue
    }
    if (!rootStat.isDirectory()) continue
    const walk = async (dir) => {
      let entries
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          await walk(full)
        } else if (entry.isFile() && entry.name === 'session.v4.jsonl.zstd') {
          try {
            const stat = await fs.stat(full)
            files.push({ path: full, id: path.basename(path.dirname(full)), size: stat.size, mtimeMs: stat.mtimeMs })
          } catch {
            /* a session directory that vanished mid-walk */
          }
        }
      }
    }
    await walk(root)
    break
  }
  return files
}

function usageFileIsStale(file) {
  const record = usageCache && usageCache.sessions[file.id]
  return (
    !record ||
    record.size !== file.size ||
    record.mtimeMs !== file.mtimeMs ||
    (record.path !== undefined && record.path !== file.path)
  )
}

/** Parse one changed session file and add its new usage to the cache record.
 *
 * A seeded session starts with a copy of its parent's history. Those copied
 * `assistant/message` events carry usage that was already counted in the
 * parent, and DSH marks the end of that copied prefix with
 * `session/end-seed { inherited: true }`. Usage at or before that seq must
 * never be added here, or every fork double-counts its parent's context.
 * Subagent sessions are emitted from the same logs; they are flagged so the
 * aggregate can keep the Usage card scoped to the sessions the sidebar lists. */
async function scanOneUsageFile(cache, file) {
  if (typeof zstdDecompress !== 'function') throw new Error('this Node build has no zstd support')
  const compressed = await fs.readFile(file.path)
  const text = (await zstdDecompress(compressed)).toString('utf8')
  const lines = text.split('\n')
  const previous = cache.sessions[file.id]
  const previousInherited = previous && typeof previous.inheritedUntil === 'number' ? previous.inheritedUntil : -1
  // Find the last inherited-seed marker first: its prefix may already be in the
  // part this scan would add, so the cutoff has to be known before adding.
  let inheritedUntil = previousInherited
  if (text.indexOf('"session/end-seed"') !== -1) {
    for (let index = 1; index < lines.length; index += 1) {
      const line = lines[index]
      if (line.indexOf('"session/end-seed"') === -1 || line.indexOf('"inherited":true') === -1) continue
      try {
        const event = JSON.parse(line)
        if (
          event.type === 'session/end-seed' &&
          event.data &&
          typeof event.data === 'object' &&
          event.data.inherited === true &&
          typeof event.seq === 'number' &&
          event.seq > inheritedUntil
        ) {
          inheritedUntil = event.seq
        }
      } catch {
        /* a damaged marker line is ignored like any other unreadable line */
      }
    }
  }
  let record = previous
  const restart =
    !record ||
    record.size > file.size ||
    (record.path !== undefined && record.path !== file.path) ||
    inheritedUntil > previousInherited
  if (restart) {
    record = {
      size: 0,
      mtimeMs: 0,
      lastSeq: -1,
      cwd: '',
      days: {},
      turn: usageZeroBucket(),
      path: file.path,
      subagent: false,
      parentSession: '',
      inheritedUntil: -1
    }
    cache.sessions[file.id] = record
  }
  const lastSeq = typeof record.lastSeq === 'number' ? record.lastSeq : -1
  let maxSeq = lastSeq
  let turn = record.turn && record.turn.peak ? record.turn : usageZeroBucket()
  const days = record.days && typeof record.days === 'object' ? record.days : {}
  let cwd = typeof record.cwd === 'string' ? record.cwd : ''
  let subagent = record.subagent === true
  let parentSession = typeof record.parentSession === 'string' ? record.parentSession : ''
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line === '') continue
    if (index === 0) {
      if (line.indexOf('"type":"session"') !== -1) {
        try {
          const header = JSON.parse(line)
          if (typeof header.cwd === 'string') cwd = header.cwd
          subagent = header.origin === 'subagent'
          if (typeof header.parentSession === 'string') parentSession = header.parentSession
        } catch {
          /* a damaged header does not stop the scan */
        }
      }
      continue
    }
    if (line.indexOf('"assistant/message"') === -1 && line.indexOf('"turn/start"') === -1) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    const seq = typeof event.seq === 'number' ? event.seq : -1
    if (seq <= lastSeq) continue
    if (seq <= inheritedUntil) {
      if (seq > maxSeq) maxSeq = seq
      continue
    }
    if (seq > maxSeq) maxSeq = seq
    if (event.type === 'turn/start') {
      turn = usageZeroBucket()
    } else if (event.type === 'assistant/message') {
      const usage = event.data && typeof event.data === 'object' ? event.data.usage : undefined
      if (!usage) continue
      const key = usageTimeKey(event.time)
      if (!days[key] || !days[key].peak) days[key] = usageZeroBucket()
      usageEventIntoBucket(days[key], usage, event.time)
      usageEventIntoBucket(turn, usage, event.time)
    }
  }
  const keepFrom = usageTimeKey(Date.now() - USAGE_KEEP_DAYS * 86400000)
  for (const key of Object.keys(days)) if (key < keepFrom) delete days[key]
  record.lastSeq = maxSeq
  record.size = file.size
  record.mtimeMs = file.mtimeMs
  record.path = file.path
  record.cwd = cwd
  record.subagent = subagent
  record.parentSession = parentSession
  record.inheritedUntil = inheritedUntil
  record.days = days
  record.turn = turn
}

function startUsageScan(stale) {
  if (usageScan !== null && usageScan.running) return
  usageScan = { running: true, total: stale.length, done: 0, startedAt: Date.now() }
  const cache = usageCache
  usageScanPromise = (async () => {
    try {
      for (const file of stale) {
        try {
          await scanOneUsageFile(cache, file)
        } catch (error) {
          await logHost('usage: ' + file.path + ': ' + describeError(error))
        }
        usageScan.done += 1
      }
      cache.updatedAt = Date.now()
      await writeUsageCacheFile(cache)
    } finally {
      if (usageScan !== null) {
        usageScan.running = false
        usageScan.finishedAt = Date.now()
      }
    }
  })().catch(() => {})
}

function usagePathOf(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
}

/** The active session plus every subagent descended from it (parentSession
 *  chain). dsh-context's per-session "family" is the same set. */
function usageFamilyOf(cache, activeId) {
  const family = new Set()
  if (typeof activeId !== 'string' || activeId === '') return family
  const children = new Map()
  for (const [id, record] of Object.entries(cache.sessions)) {
    if (record.subagent !== true) continue
    const parent = record.parentSession
    if (typeof parent !== 'string' || parent === '') continue
    let list = children.get(parent)
    if (!list) {
      list = []
      children.set(parent, list)
    }
    list.push(id)
  }
  const queue = [activeId]
  family.add(activeId)
  while (queue.length > 0) {
    const id = queue.pop()
    for (const child of children.get(id) || []) {
      if (family.has(child)) continue
      family.add(child)
      queue.push(child)
    }
  }
  return family
}

function usageFxFallback() {
  return { cnyPerUsd: USAGE_FX_FALLBACK, fetchedAt: 0, updatedAt: 0, source: 'fallback' }
}

let usageFxCache = null
let usageFxCheckedAt = 0
let usageFxPromise = null

async function loadUsageFxFile() {
  try {
    const raw = JSON.parse(await fs.readFile(USAGE_FX_FILE, 'utf8'))
    const rate = Number(raw && raw.cnyPerUsd)
    if (Number.isFinite(rate) && rate > 0) {
      return {
        cnyPerUsd: rate,
        fetchedAt: Number(raw.fetchedAt) || 0,
        updatedAt: Number(raw.updatedAt) || 0,
        source: typeof raw.source === 'string' ? raw.source : 'open.er-api.com'
      }
    }
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) await logHost('usage: fx cache unreadable: ' + describeError(error))
  }
  return null
}

async function fetchUsageFx() {
  if (typeof fetch !== 'function') return null
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(4000) : undefined
    const response = await fetch(USAGE_FX_URL, { headers: { accept: 'application/json' }, signal })
    if (!response.ok) throw new Error('HTTP ' + String(response.status))
    const body = await response.json()
    const rate = Number(body && body.result === 'success' && body.rates ? body.rates.CNY : NaN)
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('no CNY rate in the response')
    const record = {
      cnyPerUsd: rate,
      fetchedAt: Date.now(),
      updatedAt: Number(body.time_last_update_unix) ? Number(body.time_last_update_unix) * 1000 : 0,
      source: 'open.er-api.com'
    }
    try {
      await fs.mkdir(STATE_DIR, { recursive: true })
      const tmp = USAGE_FX_FILE + '.tmp-' + process.pid
      await fs.writeFile(tmp, JSON.stringify(record), 'utf8')
      await fs.rename(tmp, USAGE_FX_FILE)
    } catch (error) {
      await logHost('usage: fx cache write failed: ' + describeError(error))
    }
    return record
  } catch (error) {
    await logHost('usage: exchange rate unavailable: ' + describeError(error))
    return null
  }
}

/** USD/CNY display rate: fresh from disk within 12 h, otherwise one shared
 *  background-style fetch with a 4 s timeout. On failure the last cached rate
 *  is kept; with no cache at all the fixed fallback is used. */
async function usageFx() {
  if (usageFxCache === null) usageFxCache = await loadUsageFxFile()
  const now = Date.now()
  if (usageFxCache !== null && now - usageFxCache.fetchedAt < USAGE_FX_TTL) return usageFxCache
  if (usageFxPromise !== null) return usageFxPromise
  if (now - usageFxCheckedAt < USAGE_FX_RETRY) return usageFxCache || usageFxFallback()
  usageFxCheckedAt = now
  usageFxPromise = (async () => {
    const fetched = await fetchUsageFx()
    if (fetched !== null) usageFxCache = fetched
    return usageFxCache || usageFxFallback()
  })()
  try {
    return await usageFxPromise
  } finally {
    usageFxPromise = null
  }
}

function usageAggregate(cache, options) {
  const days = options.days
  const startKey = usageWindowStartKey(days)
  const all = usageZeroBucket()
  const project = usageZeroBucket()
  const session = usageZeroBucket()
  const last = usageZeroBucket()
  const projectPath = usagePathOf(options.projectPath)
  const allProjects = new Set()
  let allSessions = 0
  let projectSessions = 0
  const activeFamily = usageFamilyOf(cache, options.activeSessionId)
  for (const [id, record] of Object.entries(cache.sessions)) {
    let daySum = usageZeroBucket()
    for (const [key, bucket] of Object.entries(record.days || {})) {
      if (key >= startKey) usageAddBucket(daySum, bucket)
    }
    const dayHasUsage = usageBucketTotalTokens(daySum) > 0
    const recordPath = usagePathOf(record.cwd)
    const matchesProject = projectPath !== '' && recordPath === projectPath
    // Totals include subagent sessions: they make real model calls. A top-level
    // session's count still counts only that session (like dsh-context), while
    // its usage includes its whole subagent family.
    usageAddBucket(all, daySum)
    if (matchesProject) usageAddBucket(project, daySum)
    if (record.subagent !== true && dayHasUsage) {
      allSessions += 1
      if (recordPath !== '') allProjects.add(recordPath)
      if (matchesProject) projectSessions += 1
    }
    if (activeFamily.has(id)) usageAddBucket(session, daySum)
    if (id === options.activeSessionId) {
      usageAddBucket(last, record.turn || usageZeroBucket())
    }
  }
  return {
    ready: true,
    days,
    generatedAt: cache.updatedAt,
    all,
    project,
    session,
    last,
    counts: {
      all: { sessions: allSessions, projects: allProjects.size },
      project: { sessions: projectSessions },
      session: { sessions: usageBucketTotalTokens(session) > 0 ? 1 : 0 },
      last: { sessions: usageBucketTotalTokens(last) > 0 ? 1 : 0 }
    }
  }
}

async function usageStatsFor(body) {
  await ensureUsageCache()
  const fxPromise = usageFx().catch(() => null)
  const days = Math.min(USAGE_MAX_DAYS, Math.max(1, Math.round(Number(body && body.days) || 1)))
  if (usageScan !== null && usageScan.running) {
    return { ready: false, progress: { done: usageScan.done, total: usageScan.total } }
  }
  const files = await listUsageFiles()
  const stale = files.filter(usageFileIsStale)
  if (stale.length > 0) {
    startUsageScan(stale)
    return { ready: false, progress: { done: 0, total: stale.length } }
  }
  const options = {
    days,
    activeSessionId: typeof body.activeSessionId === 'string' ? body.activeSessionId : '',
    projectPath: typeof body.projectPath === 'string' ? body.projectPath : ''
  }
  return { ...usageAggregate(usageCache, options), fx: (await fxPromise) || usageFxFallback() }
}

async function handleState(scope, request) {
  if (!isOwnRequest(request)) {
    await logHost(`refused: ${request.method} host=${request.headers.get('host')}`)
    return new Response('forbidden', { status: 403 })
  }
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405 })
  const contentType = request.headers.get('content-type')
  if (!contentType || contentType.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return new Response('content type must be application/json', { status: 415 })
  }
  let raw
  try {
    raw = await request.text()
  } catch {
    return new Response('body is unreadable', { status: 400 })
  }
  if (raw.length > MAX_BODY_BYTES) return new Response('body too large', { status: 413 })
  let message
  try {
    message = JSON.parse(raw)
  } catch {
    return new Response('body is not JSON', { status: 400 })
  }
  const rpcId = isRecord(message) && typeof message.rpcId === 'string' ? message.rpcId : 'invalid-request'
  if (
    !isRecord(message) ||
    message.type !== 'client-request' ||
    typeof message.rpcId !== 'string' ||
    message.method !== ENDPOINT ||
    !isRecord(message.payload)
  ) {
    return reply(rpcId, refusal('gateway/bad-request', 'This is not a sidebar-cards request.'))
  }
  const call = message.payload
  const method = typeof call.method === 'string' ? call.method : ''
  try {
    if (method === 'get') {
      const result = await readState()
      return reply(rpcId, { ok: true, value: result })
    }
    if (method === 'strings') {
      // One body with every language: the Client asks once per page.
      const languages = {}
      let names = []
      try {
        names = await fs.readdir(UI_LOCALE_DIR)
      } catch {
        names = []
      }
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        const language = name.slice(0, -'.json'.length)
        if (!UI_LANGUAGES.has(language)) continue
        try {
          languages[language] = JSON.parse(await fs.readFile(path.join(UI_LOCALE_DIR, name), 'utf8'))
        } catch (error) {
          await logHost(`strings: ${name} unreadable (${describeError(error)})`)
        }
      }
      const count = Object.keys(languages).length
      if (count === 0) await logHost('strings: no locale/ui/*.json under ' + UI_LOCALE_DIR)
      else await logHost('strings: served ' + String(count) + ' languages (' + String(Object.keys(languages).length) + ')')
      return reply(rpcId, { ok: true, value: { languages } })
    }
    if (method === 'usageStats') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const value = await usageStatsFor(body)
      return reply(rpcId, { ok: true, value })
    }
    if (method === 'revealPath') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const target = typeof body.path === 'string' ? body.path : ''
      if (target === '') return reply(rpcId, refusal('bad-request', 'path is required'))
      try {
        await fs.lstat(target)
      } catch (error) {
        return reply(rpcId, refusal('not-found', describeError(error)))
      }
      try {
        if (process.platform === 'darwin') {
          // -R reveals and selects the item in Finder (works for files and folders).
          await run('open', ['-R', target])
        } else if (process.platform === 'win32') {
          await run('explorer.exe', ['/select,' + target])
        } else {
          await run('xdg-open', [path.dirname(target)])
        }
        return reply(rpcId, { ok: true, value: {} })
      } catch (error) {
        return reply(rpcId, refusal('file-operation-failed', describeError(error)))
      }
    }
    if (method === 'openWithApp') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const target = typeof body.path === 'string' ? body.path : ''
      const app = typeof body.app === 'string' ? body.app.trim() : ''
      if (target === '' || app === '') return reply(rpcId, refusal('bad-request', 'path and app are required'))
      try {
        await fs.lstat(target)
      } catch (error) {
        return reply(rpcId, refusal('not-found', describeError(error)))
      }
      try {
        if (process.platform === 'darwin') {
          await run('open', ['-a', app, '--', target])
        } else if (process.platform === 'win32') {
          // Windows has no "open with this app name" alongside a path; the shell
          // does expose the registered editor through the Edit verb, and falls back
          // to the default handler when no editor is registered.
          const escaped = target.replace(/'/g, "''")
          const script =
            "try { Start-Process -LiteralPath '" +
            escaped +
            "' -Verb Edit -ErrorAction Stop } catch { Start-Process -LiteralPath '" +
            escaped +
            "' }"
          await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])
        } else {
          await run('xdg-open', [target])
        }
        return reply(rpcId, { ok: true, value: {} })
      } catch (error) {
        return reply(rpcId, refusal('file-operation-failed', describeError(error)))
      }
    }
    if (method === 'dirCreate') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const root = typeof body.root === 'string' ? body.root : ''
      const dir = typeof body.dir === 'string' ? body.dir : ''
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (root === '' || dir === '' || name === '') return reply(rpcId, refusal('bad-request', 'root, dir and name are required'))
      if (name === '.' || name === '..' || name.indexOf('/') !== -1 || name.indexOf('\\') !== -1) {
        return reply(rpcId, refusal('bad-request', 'invalid name'))
      }
      let rootReal
      let dirReal
      try {
        rootReal = await fs.realpath(root)
        dirReal = await fs.realpath(dir)
      } catch (error) {
        return reply(rpcId, refusal('not-found', describeError(error)))
      }
      if (dirReal !== rootReal && !dirReal.startsWith(rootReal + path.sep)) {
        return reply(rpcId, refusal('bad-request', 'folder is outside the workspace'))
      }
      try {
        const target = path.join(dirReal, name)
        await fs.mkdir(target)
        return reply(rpcId, { ok: true, value: { path: target } })
      } catch (error) {
        return reply(rpcId, refusal('file-operation-failed', describeError(error)))
      }
    }
    if (method === 'fileCreate') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const root = typeof body.root === 'string' ? body.root : ''
      const dir = typeof body.dir === 'string' ? body.dir : ''
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (root === '' || dir === '' || name === '') return reply(rpcId, refusal('bad-request', 'root, dir and name are required'))
      if (name === '.' || name === '..' || name.indexOf('/') !== -1 || name.indexOf('\\') !== -1) {
        return reply(rpcId, refusal('bad-request', 'invalid name'))
      }
      let rootReal
      let dirReal
      try {
        rootReal = await fs.realpath(root)
        dirReal = await fs.realpath(dir)
      } catch (error) {
        return reply(rpcId, refusal('not-found', describeError(error)))
      }
      if (dirReal !== rootReal && !dirReal.startsWith(rootReal + path.sep)) {
        return reply(rpcId, refusal('bad-request', 'folder is outside the workspace'))
      }
      try {
        const target = path.join(dirReal, name)
        await fs.writeFile(target, '', { flag: 'wx' })
        return reply(rpcId, { ok: true, value: { path: target } })
      } catch (error) {
        return reply(rpcId, refusal('file-operation-failed', describeError(error)))
      }
    }
    if (method === 'fileRename' || method === 'fileDelete') {
      const body = call.payload && typeof call.payload === 'object' ? call.payload : {}
      const root = typeof body.root === 'string' ? body.root : ''
      const target = typeof body.path === 'string' ? body.path : ''
      if (root === '' || target === '') return reply(rpcId, refusal('bad-request', 'root and path are required'))
      let rootReal
      try {
        rootReal = await fs.realpath(root)
      } catch (error) {
        return reply(rpcId, refusal('bad-request', 'workspace root is not readable: ' + describeError(error)))
      }
      const resolved = path.resolve(target)
      let parentReal
      try {
        parentReal = await fs.realpath(path.dirname(resolved))
      } catch (error) {
        return reply(rpcId, refusal('not-found', 'parent folder is missing: ' + describeError(error)))
      }
      const inside = parentReal === rootReal || parentReal.startsWith(rootReal + path.sep)
      if (!inside || resolved === rootReal) return reply(rpcId, refusal('bad-request', 'path is outside the workspace'))
      try {
        if (method === 'fileRename') {
          const name = typeof body.name === 'string' ? body.name.trim() : ''
          if (name === '' || name === '.' || name === '..' || name.indexOf('/') !== -1 || name.indexOf('\\') !== -1) {
            return reply(rpcId, refusal('bad-request', 'invalid name'))
          }
          const next = path.join(parentReal, name)
          if (next === resolved) return reply(rpcId, { ok: true, value: { path: next } })
          await fs.rename(resolved, next)
          return reply(rpcId, { ok: true, value: { path: next } })
        }
        await fs.lstat(resolved)
        const trashed = await trashPath(resolved)
        return reply(rpcId, { ok: true, value: { trashed } })
      } catch (error) {
        return reply(rpcId, refusal('file-operation-failed', describeError(error)))
      }
    }
    if (method === 'save') {
      const incoming = isRecord(call.payload) && Object.prototype.hasOwnProperty.call(call.payload, 'state') ? call.payload.state : call.state
      const written = await writeState(incoming)
      if (!written.ok) return reply(rpcId, refusal('sidebar-cards/rejected', written.reason))
      return reply(rpcId, { ok: true, value: written })
    }
    if (method === 'reset') {
      await fs.rm(STATE_FILE, { force: true })
      return reply(rpcId, { ok: true, value: { ok: true } })
    }
    return reply(rpcId, refusal('sidebar-cards/unknown-method', `Unknown method "${method}".`))
  } catch (error) {
    await logHost(`${method || 'unknown'} failed: ${describeError(error)}`)
    return reply(rpcId, refusal('sidebar-cards/failed', describeError(error)))
  }
}

function mount(scope) {
  const connection = serviceOf(scope, 'connection')
  if (!connection || !connection.fetch || typeof connection.fetch.register !== 'function') return null
  return connection.fetch.register({
    path: ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: (request) => handleState(scope, request),
  })
}

function serviceOf(scope, name) {
  if (!scope) return null
  try {
    if (typeof scope.get === 'function') {
      const service = scope.get(name)
      if (service) return service
    }
  } catch {
    /* a service that is not mounted yet */
  }
  try {
    return scope[name] || null
  } catch {
    return null
  }
}

export const name = 'dsh-sidebar-cards'

export function apply(ctx) {
  let disposed = false
  let dispose = null
  let retry = null
  let attempts = 0

  const attach = (scope) => {
    if (disposed || dispose) return
    attempts += 1
    try {
      dispose = mount(scope)
    } catch (error) {
      console.error(`[${PACKAGE}] failed to register ${ROUTE_PATH}`, error)
      logHost(`mount failed: ${describeError(error)}`)
    }
    if (dispose) {
      logHost(`route mounted at ${ROUTE_PATH} (attempt ${attempts})`)
      return
    }
    if (!disposed) retry = setTimeout(() => attach(scope), 1000)
  }

  try {
    if (typeof ctx.inject === 'function') ctx.inject(['connection'], attach)
    else attach(ctx)
  } catch (error) {
    console.error(`[${PACKAGE}] host half could not start`, error)
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(
      () => () => {
        disposed = true
        if (retry) clearTimeout(retry)
        retry = null
        if (typeof dispose === 'function') {
          try {
            dispose()
          } catch {
            /* the Host already tore the route down */
          }
        }
        dispose = null
      },
      `${PACKAGE}: state route`,
    )
  }
}

// Exposed for a local probe script; not a public API.
export const __usageTest = {
  usageStatsFor,
  usageTimeKey,
  usageTimeIsPeak,
  usageWindowStartKey,
  usageFamilyOf,
  usageAggregate,
  usageFx
}
