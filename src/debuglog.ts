import { onPageChange, pageWindow } from './page.ts'
import { pagePath } from './route.ts'
import type { Settings, Store } from './settings.ts'
import { timelineEntries, timelineEntry, TIMELINE } from './x.ts'

// The debug log: while `debugLog` is on, what happens to the timeline as the user reads it, kept in
// this browser only, to find out afterwards why a post went missing or the masonry moved.

declare const GM_info: { script?: { version?: string } } | undefined
const KEY = 'xrevamp:debuglog'
const MAX = 3000 // entries kept, the oldest go first
export type LogEntry = [time: number, type: string, data?: unknown]

const MODIFIERS = [['ctrlKey', 'Ctrl', '⌃'], ['altKey', 'Alt', '⌥'], ['shiftKey', 'Shift', '⇧'], ['metaKey', 'Meta', '⌘']] as const

/** A key press as the setting keeps it, such as "Alt+Shift+KeyM"; by the key's place, so it holds in any layout. */
export function keyOf(event: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'code'>) {
  return [...MODIFIERS.filter(([flag]) => event[flag]).map(([, name]) => name), event.code].join('+')
}

/** How a key press reads: "⌥⇧M" on a Mac, "Alt+Shift+M" elsewhere. */
export function showKey(combo: string, mac = /Mac|iP(hone|ad)/.test(navigator.platform)) {
  const parts = combo.split('+')
  const key = parts.pop()!.replace(/^(Key|Digit)/, '')
  const mods = MODIFIERS.filter(([, name]) => parts.includes(name)).map(([, name, symbol]) => (mac ? symbol : name))
  return mac ? mods.join('') + key : [...mods, key].join('+')
}

/** A card drawn now: its height and top in the window, its lane, and X-Revamp's marks on it. */
export type Card = { h: number; top: number; lane: string; marks: string }

/**
 * What changed between two looks at the timeline that a reader would notice: a card on screen that
 * got no height, left the page or changed lanes, and entries X took out of its list or put in
 * before one it had (more posts at the end are only the next page).
 */
export function compare(before: Map<string, Card>, after: Map<string, Card>, beforeItems: string[], afterItems: string[], height: number) {
  const events: [string, unknown][] = []
  const kept = new Set(afterItems)
  const removed = beforeItems.filter((id) => !kept.has(id))
  if (removed.length) events.push(['removed', { ids: removed.slice(0, 10), count: removed.length, items: afterItems.length }])
  const known = new Set(beforeItems)
  const added = afterItems.filter((id, at) => !known.has(id) && afterItems.slice(at).some((next) => known.has(next)))
  if (added.length) events.push(['added', { ids: added.slice(0, 10), count: added.length, at: afterItems.indexOf(added[0]!), items: afterItems.length }])
  for (const [id, was] of before) {
    if (!(was.h > 0 && was.top < height && was.top + was.h > 0)) continue // not on screen
    const now = after.get(id)
    if (!now) {
      if (kept.has(id)) events.push(['unmount', { id, top: Math.round(was.top), lane: was.lane }])
    } else if (now.h === 0) events.push(['hidden', { id, top: Math.round(was.top), lane: was.lane, marks: now.marks }])
    else if (now.lane !== was.lane) events.push(['lane', { id, from: was.lane, to: now.lane, top: Math.round(now.top) }])
  }
  return events
}

export function installDebugLog(store: Store) {
  let entries: LogEntry[] = []
  try {
    entries = JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {} // a broken log starts again
  let dirty = false
  const save = () => {
    if (!dirty) return
    dirty = false
    try {
      localStorage.setItem(KEY, JSON.stringify(entries))
    } catch {
      entries = entries.slice(entries.length >> 1) // storage full: keep the newer half
    }
  }
  const log = (type: string, data?: unknown) => {
    if (!store.get().debugLog) return
    entries.push(data === undefined ? [Date.now(), type] : [Date.now(), type, data])
    if (entries.length > MAX) entries.splice(0, entries.length - MAX)
    dirty = true
  }
  setInterval(save, 2000)
  addEventListener('pagehide', save)

  // Who moved the page: X's code or X-Revamp's, from the stack of each scroll it is told to make.
  const page = pageWindow() as Window & Record<'scrollTo' | 'scrollBy', (...args: unknown[]) => void>
  const own = { scrollTo: page.scrollTo, scrollBy: page.scrollBy }
  let writer = ''
  const patch = (on: boolean) => {
    for (const name of ['scrollTo', 'scrollBy'] as const) {
      page[name] = on ? function (this: unknown, ...args: unknown[]) {
        writer = `${name} ${(new Error().stack ?? '').split('\n').slice(2, 5).map((line) => line.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^)]*\/([^/)]+)\)?/, '$1')).join(' < ')}`
        return own[name].apply(this, args)
      } : own[name]
    }
  }

  let lastInput = 0
  for (const type of ['wheel', 'keydown', 'pointerdown', 'touchmove']) addEventListener(type, () => (lastInput = performance.now()), { passive: true, capture: true })
  addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null
    const what = target?.closest('[aria-label], a[href], button')
    log('click', what?.getAttribute('aria-label') ?? what?.getAttribute('href') ?? target?.tagName)
  }, { capture: true })
  addEventListener('error', (event) => log('error', String(event.message).slice(0, 200)))
  // The moment the user saw something wrong, by the key the user chose; not while typing.
  addEventListener('keydown', (event) => {
    const { debugLog, debugMarkKey } = store.get()
    if (!debugLog || keyOf(event) !== debugMarkKey) return
    if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return
    event.preventDefault()
    log('MARK')
    const note = Object.assign(document.createElement('div'), { textContent: 'X-Revamp ● MARK' })
    note.style.cssText = 'position:fixed;left:50%;top:16px;z-index:2147483647;transform:translateX(-50%);padding:6px 14px;border-radius:9999px;background:rgb(29,155,240);color:#fff;font:13px/18px system-ui,sans-serif'
    document.body.append(note)
    setTimeout(() => note.remove(), 1200)
  }, { capture: true })

  let path = ''
  let classes = ''
  onPageChange(() => {
    if (pagePath() !== path) log('page', (path = pagePath()))
    const now = ['xrevamp-masonry', 'xrevamp-sheet', 'xrevamp-wide'].filter((name) => document.documentElement.classList.contains(name)).join(' ')
    if (now !== classes) log('state', (classes = now))
  })

  // Each frame: a jump of the page that no input of the user's made. Every 150ms: the cards.
  let cards = new Map<string, Card>()
  let items: string[] = []
  let listPath = ''
  let y = scrollY
  let looked = 0
  let running = false
  const frame = (time: number) => {
    if (!store.get().debugLog) return void (running = false)
    requestAnimationFrame(frame)
    if (Math.abs(scrollY - y) > 40 && time - lastInput > 500) log('jump', { from: Math.round(y), to: Math.round(scrollY), by: writer || 'no script: the page got shorter, or the browser kept its place' })
    if (scrollY !== y) writer = ''
    y = scrollY
    if (time - looked < 150) return
    looked = time
    const ul = document.querySelector(TIMELINE)
    const next = new Map<string, Card>()
    for (const li of (ul?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
      const id = timelineEntry(li)?.entry_id
      if (!id) continue
      const box = li.getBoundingClientRect()
      next.set(id, { h: Math.round(box.height), top: box.top, lane: li.style.getPropertyValue('--xrevamp-lane'), marks: [li.dataset.xrevamp, li.dataset.xrevampQuote].filter(Boolean).join(' ') })
    }
    const nextItems = ul?.firstElementChild ? timelineEntries(ul.firstElementChild).map((entry) => entry.entry_id ?? '') : []
    // Another page's list is another list, not a change of this one.
    if (listPath === pagePath()) for (const [type, data] of compare(cards, next, items, nextItems, innerHeight)) log(type, data)
    else if (nextItems.length) log('list', { items: nextItems.length, lanes: ul instanceof HTMLElement ? ul.style.getPropertyValue('--xrevamp-lanes') : '' })
    listPath = pagePath()
    cards = next
    items = nextItems
  }
  store.subscribe((values: Settings) => {
    patch(values.debugLog)
    if (!values.debugLog || running) return
    running = true
    y = scrollY
    path = pagePath()
    log('start', { version: typeof GM_info === 'object' ? GM_info?.script?.version : undefined, page: path, window: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, agent: navigator.userAgent })
    requestAnimationFrame(frame)
  })

  const stamp = (time: number) => new Date(time).toLocaleString('sv').replace(' ', 'T') + `.${String(time % 1000).padStart(3, '0')}`
  return {
    count: () => entries.length,
    /** The log as text: the settings first, then one line per entry. */
    text: () => [`X-Revamp debug log, ${stamp(Date.now())}`, `settings ${JSON.stringify(store.get())}`, '', ...entries.map(([time, type, data]) => `${stamp(time)} ${type}${data === undefined ? '' : ` ${typeof data === 'string' ? data : JSON.stringify(data)}`}`)].join('\n'),
    clear: () => {
      entries = []
      localStorage.removeItem(KEY)
    },
  }
}

export type DebugLog = ReturnType<typeof installDebugLog>
