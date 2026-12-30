#!/usr/bin/env node
/**
 * Smoke test for the client half.
 *
 * Runs the bundle the way the module loader does — no browser, no React — and
 * checks the three things a broken build usually gets wrong:
 *
 *   1. the factory builds and exports `inject` + `apply`;
 *   2. `apply` registers the sidebar slot and the footer switch;
 *   3. every card renders without throwing (a stub React executes the components).
 *
 * It also checks that every `locale/ui/*.json` carries the same keys as English,
 * so a half-translated string cannot slip into a release.
 *
 * Usage: node scripts/smoke.mjs      (from the package root)
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const notes = []

function fail(message) {
  failures.push(message)
}

function ok(message) {
  notes.push(message)
}

/* ------------------------------------------------------------------ DOM stub */

const stubElement = () => ({
  style: {},
  dataset: {},
  classList: { add() {}, remove() {}, contains: () => false },
  appendChild() {},
  removeChild() {},
  setAttribute() {},
  setAttributeNS() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
  children: [],
  getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, bottom: 0, left: 0, right: 0 })
})

const doc = {
  documentElement: stubElement(),
  body: stubElement(),
  head: stubElement(),
  visibilityState: 'visible',
  getElementById: () => null,
  createElement: () => stubElement(),
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {}
}

/* ------------------------------------------------------------------ React stub */

const HookState = { index: 0 }

const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: Object.assign({}, props || {}, { children: children.length <= 1 ? children[0] : children }),
    children: children.flat()
  }),
  useState: (initial) => {
    HookState.index += 1
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useRef: (initial) => ({ current: initial }),
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useEffect: () => {},
  useLayoutEffect: () => {},
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  Fragment: 'fragment',
  Component: class {
    constructor(props) {
      this.props = props
    }
  }
}

const makeProxy = () =>
  new Proxy(function () {}, {
    get: (target, prop) => (prop === Symbol.toPrimitive ? () => '' : prop === 'then' ? undefined : proxy),
    apply: () => proxy,
    construct: () => proxy
  })
const proxy = makeProxy()
const requireStub = (name) => (name === 'react' ? React : proxy)

/* ------------------------------------------------------------------ load */

let captured
const win = {
  __ModuleLoader__: {
    load: (spec) => {
      captured = spec
    }
  },
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  getComputedStyle: () => ({ overflowY: 'auto' }),
  MutationObserver: class {
    observe() {}
    disconnect() {}
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { userAgent: 'Macintosh', language: 'zh-CN', languages: ['zh-CN'] },
  requestAnimationFrame: (fn) => {
    fn()
  },
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval() {}
}

const source = readFileSync(join(ROOT, 'client.js'), 'utf8')
try {
  new Function(
    'window',
    'document',
    'navigator',
    'localStorage',
    'requestAnimationFrame',
    'setTimeout',
    'clearTimeout',
    'setInterval',
    'clearInterval',
    'MutationObserver',
    'getComputedStyle',
    'require',
    'console',
    source
  )(
    win,
    doc,
    win.navigator,
    win.localStorage,
    win.requestAnimationFrame,
    setTimeout,
    clearTimeout,
    win.setInterval,
    win.clearInterval,
    win.MutationObserver,
    win.getComputedStyle,
    requireStub,
    console
  )
} catch (error) {
  fail('client.js threw while evaluating: ' + error.message)
}

if (captured === undefined) fail('client.js did not call window.__ModuleLoader__.load')
else if (captured.id !== 'dsh-sidebar-cards') fail('unexpected module id: ' + captured.id)

/* ------------------------------------------------------------------ apply */

let rootComponent
let switchComponent
let exportsForTest
if (captured !== undefined) {
  let exportsObj
  exportsForTest = undefined
  try {
    exportsObj = captured.factory(requireStub)
  } catch (error) {
    fail('factory threw: ' + error.message)
  }
  if (exportsObj !== undefined) {
    if (!Array.isArray(exportsObj.inject) || exportsObj.inject.length === 0) fail('exports.inject is missing')
    if (typeof exportsObj.apply !== 'function') fail('exports.apply is missing')
    const ctx = {
      slots: {
        inject: (name, fn) => fn(),
        register: (meta, component) => {
          if (meta.name === 'sidebar.workspaces') rootComponent = component
          if (meta.name === 'sidebar.footer.action') switchComponent = component
          return () => {}
        },
        subscribe: () => () => {},
        entriesOfSlot: () => []
      },
      effect: (fn) => {
        try {
          const out = fn()
          return typeof out === 'function' ? out : () => {}
        } catch {
          return () => {}
        }
      },
      get: () => undefined,
      locale: { bind: () => (key) => key },
      connection: { rpc: { call: async () => null } },
      reflect: { provide: () => () => {} }
    }
    exportsForTest = exportsObj
    try {
      exportsObj.apply(ctx)
    } catch (error) {
      fail('apply threw: ' + error.message)
    }
  }
}

if (captured !== undefined) {
  try {
    behaviourChecks(captured.factory(requireStub))
  } catch (error) {
    fail('behaviour checks threw: ' + error.message)
  }
}

if (rootComponent === undefined) fail('sidebar.workspaces was not registered')
if (switchComponent === undefined) fail('sidebar.footer.action was not registered')

/* ------------------------------------------------------------------ render */

const emptyStore = {
  getSnapshot: () => ({
    items: [],
    ids: [],
    byId: {},
    archivedSessionIds: [],
    pinnedSessionIds: [],
    panels: [],
    entries: [],
    values: {}
  }),
  subscribe: () => () => {}
}

function renderTree(node, depth) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) renderTree(child, depth)
    return
  }
  if (typeof node.type === 'function') {
    HookState.index = 0
    let out
    try {
      out =
        node.type.prototype && typeof node.type.prototype.render === 'function'
          ? new node.type(node.props).render()
          : node.type(node.props)
    } catch (error) {
      fail('component threw: ' + (node.type.name || 'anonymous') + ' → ' + error.message)
      return
    }
    renderTree(out, depth + 1)
    return
  }
  renderTree(node.children, depth)
}

if (rootComponent !== undefined) {
  try {
    HookState.index = 0
    const tree = rootComponent({
      workspacesStore: emptyStore,
      sessionsStore: emptyStore,
      pluginEntriesStore: emptyStore,
      actions: {},
      wide: true,
      width: 320
    })
    renderTree(tree, 0)
    ok('cards render with an empty store')
  } catch (error) {
    fail('Root threw: ' + error.message)
  }
}

// The Usage card is off by default: switch it on for one render to make sure the
// whole card (range chips, four rows, price note) builds without throwing.
if (rootComponent !== undefined && exportsForTest && exportsForTest.__test && typeof exportsForTest.__test.setState === 'function') {
  const test = exportsForTest.__test
  const before = test.getState()
  try {
    test.setState({ cardsShow: { plugins: true, files: true, usage: true } })
    HookState.index = 0
    const tree = rootComponent({
      workspacesStore: emptyStore,
      sessionsStore: emptyStore,
      pluginEntriesStore: emptyStore,
      actions: {},
      wide: true,
      width: 320
    })
    renderTree(tree, 0)
    ok('usage card renders when enabled')
  } catch (error) {
    fail('usage card threw: ' + error.message)
  } finally {
    test.setState({ cardsShow: before.cardsShow })
  }
}

if (rootComponent !== undefined && exportsForTest && exportsForTest.__test && typeof exportsForTest.__test.setState === 'function') {
  const test = exportsForTest.__test
  const before = test.getState()
  try {
    test.setState({
      cardsShow: { plugins: true, files: true, usage: true },
      cardGroups: [{ cards: ['workspaces', 'plugins', 'files', 'usage'], active: 'plugins' }],
      workspaceCollapsed: false,
      pluginCollapsed: false,
      filesCollapsed: false,
      usageCollapsed: false
    })
    HookState.index = 0
    const tree = rootComponent({
      workspacesStore: emptyStore,
      sessionsStore: emptyStore,
      pluginEntriesStore: emptyStore,
      actions: {},
      wide: true,
      width: 320
    })
    renderTree(tree, 0)
    ok('grouped cards render with a shared tab header')
  } catch (error) {
    fail('grouped cards threw: ' + error.message)
  } finally {
    test.setState(before)
  }
}

if (switchComponent !== undefined) {
  try {
    HookState.index = 0
    renderTree(switchComponent({ wide: true }), 0)
    ok('footer switch renders')
  } catch (error) {
    fail('ViewSwitch threw: ' + error.message)
  }
}

/* ------------------------------------------------------------------ behaviour */

// Pure helpers behind the UI rules, exercised directly: search matching, the
// relative-time buckets, the blank-session rule and the pin migration.
function behaviourChecks(exportsObj) {
  const test = exportsObj && exportsObj.__test
  if (test === undefined) {
    fail('exports.__test is missing, behaviour checks skipped')
    return
  }
  const check = (label, actual, expected) => {
    const same = JSON.stringify(actual) === JSON.stringify(expected)
    if (!same) fail('behaviour: ' + label + ' → ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected))
  }

  // search: folder names and titles, never the shared path prefix
  check('matchesWorkspace prefix miss', test.matchesWorkspace({ title: '', path: '/Users/me/best/proj' }, 'best'), false)
  check('matchesWorkspace title hit', test.matchesWorkspace({ title: 'best app' }, 'best'), true)
  check('matchesWorkspace folder hit', test.matchesWorkspace({ title: '', path: '/x/ai_try' }, 'ai_try'), true)
  check('matchesSession title hit', test.matchesSession({ title: 'Best plan' }, 'best'), true)
  check('matchesSession cwd ignored', test.matchesSession({ title: 'plan', cwd: '/a/best/x' }, 'best'), false)
  check('baseName', test.baseName('/x/y/z/'), 'z')

  // relative time buckets (English fallback)
  const now = Date.now()
  check('relativeTime minutes', test.relativeTime(now - 5 * 60000), '5 min')
  check('relativeTime hours', test.relativeTime(now - 3 * 3600000), '3 h')
  check('relativeTime days', test.relativeTime(now - 23 * 86400000), '23 d')

  // blank sessions: only the main view's own session is listed
  const blankSnapshot = {
    ids: ['a', 'b'],
    byId: {
      a: { blank: true, retainedBy: { mainView: 1 } },
      b: { blank: true, retainedBy: { mainView: 0 } }
    }
  }
  check('visibleBlankSessionId current', test.visibleBlankSessionId(blankSnapshot), 'a')
  check(
    'visibleBlankSessionId non-blank main',
    test.visibleBlankSessionId({ ids: ['a'], byId: { a: { blank: false, retainedBy: { mainView: 1 } } } }),
    undefined
  )

  // favorites survive a round trip and are de-duplicated
  check('favorites sanitize', test.sanitize({ favorites: ['a', 'a', 'b', ''], favoriteOnly: true }).favorites, ['a', 'b'])
  check('favoriteOnly normalize', test.sanitize({ favoriteOnly: 'yes' }).favoriteOnly, false)

  // optional cards: defaults, normalised order, days clamp
  check('cardsShow defaults', test.sanitize({}).cardsShow, { plugins: true, files: true, usage: false })
  check('cardOrder normalise', test.sanitize({ cardOrder: ['usage', 'bogus', 'usage'] }).cardOrder, ['usage', 'workspaces', 'plugins', 'files'])
  const grouped = test.sanitize({ cardGroups: [{ cards: ['workspaces', 'usage'], active: 'usage' }, { cards: ['files', 'plugins'], active: 'bogus' }] })
  check('cardGroups active fallback', grouped.cardGroups, [{ cards: ['workspaces', 'usage'], active: 'usage' }, { cards: ['files', 'plugins'], active: 'files' }])
  check('cardOrder flatten from groups', grouped.cardOrder, ['workspaces', 'usage', 'files', 'plugins'])
  check('cardGroups complete missing cards', test.sanitize({ cardGroups: [{ cards: ['usage'] }] }).cardOrder, ['usage', 'workspaces', 'plugins', 'files'])
  const singleGroups = test.sanitize({}).cardGroups
  const merged = test.mergeCardGroups(singleGroups, 'usage', 'files', false, false)
  check('merge cards into one group', merged.map((g) => g.cards.join('+')).join('|'), 'workspaces|plugins|files+usage')
  check('dropped card becomes active', merged.find((g) => g.cards.indexOf('usage') !== -1).active, 'usage')
  const reordered = test.mergeCardGroups(merged, 'files', 'usage', true, true)
  check('reorder tabs in a group', reordered.find((g) => g.cards.indexOf('usage') !== -1).cards.join('+'), 'usage+files')
  const allGroup = [{ cards: ['workspaces', 'plugins', 'files', 'usage'], active: 'workspaces' }]
  const splitAfterActive = test.splitCardAfterGroups(allGroup, 'files', 'workspaces')
  check('body drop splits after group', splitAfterActive.map((g) => g.cards.join('+')).join('|'), 'workspaces+plugins+usage|files')
  const splitOwnBody = test.splitCardAfterGroups(allGroup, 'workspaces', 'workspaces')
  check('split active card on its own body', splitOwnBody.map((g) => g.cards.join('+')).join('|'), 'plugins+files+usage|workspaces')
  const twoGroups = [{ cards: ['workspaces', 'plugins', 'files'], active: 'plugins' }, { cards: ['usage'], active: 'usage' }]
  const splitAfterOther = test.splitCardAfterGroups(twoGroups, 'plugins', 'usage')
  check('body drop after another group', splitAfterOther.map((g) => g.cards.join('+')).join('|'), 'workspaces+files|usage|plugins')
  const standaloneMoved = test.splitCardAfterGroups(singleGroups, 'workspaces', 'files')
  check('body drop moves a standalone card', standaloneMoved.map((g) => g.cards.join('+')).join('|'), 'plugins|files|workspaces|usage')
  check('standalone own-body drop is a no-op', test.splitCardAfterGroups([{ cards: ['workspaces'], active: 'workspaces' }], 'workspaces', 'workspaces'), null)
  const sized = test.sanitize({ cardGroups: [{ cards: ['plugins', 'usage'], active: 'plugins', height: 210 }] })
  check('merged group keeps its height', sized.cardGroups[0].height, 210)
  const singleSized = test.sanitize({ cardGroups: [{ cards: ['usage'], active: 'usage', height: 300 }] })
  check('single card group drops stored height', Object.prototype.hasOwnProperty.call(singleSized.cardGroups[0], 'height'), false)
  const heightMerged = test.mergeCardGroups([{ cards: ['plugins'], active: 'plugins' }, { cards: ['files', 'usage'], active: 'usage', height: 260 }], 'plugins', 'usage', false, false)
  check('merge keeps target group height', heightMerged.find((g) => g.cards.indexOf('usage') !== -1).height, 260)
  const heightSplit = test.splitCardAfterGroups([{ cards: ['plugins', 'files'], active: 'files', height: 260 }], 'files', 'plugins')
  check('split clears the old group height at one tab', Object.prototype.hasOwnProperty.call(heightSplit[0], 'height'), false)
  check('split card has no carried height', Object.prototype.hasOwnProperty.call(heightSplit[1], 'height'), false)
  check('usageDays clamp', test.sanitize({ usageDays: 0 }).usageDays, 1)

  // usage aggregation: bucket names map from the projection, price is per million
  const sum = test.usageAdd(test.usageAdd(test.usageEmpty(), { uncachedInputTokens: 1000000, outputTokens: 1000000 }), { cacheReadTokens: 1000000 })
  check('usage tokens', test.usageTokens(sum), 3000000)
  check('usage cost', Math.round(test.usageCost(sum) * 1000) / 1000, 10.04)
  const last = test.usageEventAdd(test.usageEmpty(), { type: 'assistant/message', data: { usage: { inputTokens: 100, outputTokens: 50 } } })
  check('usage event tokens', test.usageTokens(last), 150)
  check('usage format', test.formatUsageTokens(1500000), '1.50M')
  check('usage cost cents (>=100)', test.formatUsageCost(154.32), '¥154.32')
  check('usage cost cents (whole)', test.formatUsageCost(154), '¥154.00')
  check('usage cost tiny (4 decimals)', test.formatUsageCost(0.2568), '¥0.2568')
  check('usage cost sub-cent (4 decimals)', test.formatUsageCost(0.005), '¥0.0050')
  check('usage cost (zero)', test.formatUsageCost(0), '¥0')
  check('usage currency zh-Hans', test.usageCurrencyForLang('zh-Hans'), 'cny')
  check('usage currency zh-Hant', test.usageCurrencyForLang('zh-Hant'), 'cny')
  check('usage currency en', test.usageCurrencyForLang('en'), 'usd')
  check('usage cost usd', test.formatUsageCost(7, 'usd', 7), '$1.00')
  check('usage cost usd tiny', test.formatUsageCost(1, 'usd', 7), '$0.1429')
  const both = test.usageEmpty()
  const bucket = { peak: Object.assign({}, both, { uncached: 1000000, output: 1000000 }), off: Object.assign({}, both, { uncached: 1000000, output: 1000000 }) }
  check('usage bucket tokens', test.usageBucketTokens(bucket), 4000000)
  check('usage bucket cost (off is half)', test.usageBucketCost(bucket), 15)
  const tip = test.usageBucketTooltip(bucket, { sessions: 3, projects: 2 })
  const tipCells = tip.props.children.props.children
  const tipHeads = tipCells.filter((cell) => cell && cell.props && typeof cell.props.className === 'string' && cell.props.className.indexOf('dsc-usagetip-head') !== -1)
  const tipNames = tipCells.filter((cell) => cell && cell.props && typeof cell.props.className === 'string' && cell.props.className.indexOf('dsc-usagetip-name') !== -1)
  const tipCounts = tipCells.filter((cell) => cell && cell.props && typeof cell.props.className === 'string' && cell.props.className.indexOf('dsc-usagetip-counts') !== -1)
  check('usage tooltip sections', tipHeads.length, 2)
  check('usage tooltip rows (4 items + subtotal, twice)', tipNames.length, 10)
  check('usage tooltip total row', tipNames[4].props.children, 'Subtotal')
  check('usage tooltip counts row', tipCounts.length, 1)
  check('usage tooltip counts text', tipCounts[0].props.children, 'usage.tipSessions 3 · usage.tipProjects 2')

  // pins from another layout must not survive
  const sanitized = test.sanitize({ layoutVersion: 3, panelPins: { files: 500 } })
  check('layoutVersion drops pins', sanitized.panelPins, { workspaces: null, plugins: null, files: null, usage: null })
  check('layoutVersion kept', test.sanitize({ layoutVersion: 4 }).layoutVersion, 4)
}

/* ------------------------------------------------------------------ strings */

// Every literal key the client asks for must exist in English. Dynamic keys
// (`t(someVariable)`) are skipped by construction.
const enDictionary = JSON.parse(readFileSync(join(ROOT, 'locale/ui/en.json'), 'utf8'))
const used = new Set()
for (const match of source.matchAll(/\b(?:t|tf)\(\s*'([A-Za-z0-9_.-]+)'/g)) used.add(match[1])
for (const match of source.matchAll(/\b(?:t|tf)\(\s*"([A-Za-z0-9_.-]+)"/g)) used.add(match[1])
const unknown = [...used].filter((key) => !(key in enDictionary)).sort()
if (unknown.length > 0) fail('client uses keys missing from locale/ui/en.json: ' + unknown.slice(0, 8).join(', '))
const unused = Object.keys(enDictionary).filter(
  (key) => !source.includes("'" + key + "'") && !source.includes('"' + key + '"')
)
if (unused.length > 0) console.log('  note  unused English keys: ' + unused.length + ' (e.g. ' + unused.slice(0, 5).join(', ') + ')')

/* ------------------------------------------------------------------ locales */

const enKeys = Object.keys(JSON.parse(readFileSync(join(ROOT, 'locale/ui/en.json'), 'utf8'))).sort()
for (const name of readdirSync(join(ROOT, 'locale/ui')).filter((file) => file.endsWith('.json'))) {
  if (name === 'en.json') continue
  const keys = Object.keys(JSON.parse(readFileSync(join(ROOT, 'locale/ui', name), 'utf8'))).sort()
  const missing = enKeys.filter((key) => !keys.includes(key))
  const extra = keys.filter((key) => !enKeys.includes(key))
  if (missing.length > 0) fail(name + ' is missing keys: ' + missing.slice(0, 5).join(', ') + (missing.length > 5 ? ' …' : ''))
  if (extra.length > 0) fail(name + ' has keys English lacks: ' + extra.slice(0, 5).join(', '))
}

/* ------------------------------------------------------------------ report */

for (const note of notes) console.log('  ok  ' + note)
if (failures.length > 0) {
  console.error('\nsmoke: ' + failures.length + ' failure(s)')
  for (const message of failures) console.error('  - ' + message)
  process.exit(1)
}
console.log('\nsmoke: all checks passed')
