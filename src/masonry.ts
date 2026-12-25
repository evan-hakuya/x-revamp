import { addStyle, onPageChange, queuePageCheck } from './page.ts'
import { feedKind, pagePath, type FeedKind } from './route.ts'
import type { Settings, Store } from './settings.ts'
import { columnMasonry, WIDE_ROW } from './masonry-list.ts'
import { ACTIONS, BANNER, findList, findVirtualizer, interceptOptions, TIMELINE, type Virtualizer, VIEWS } from './x.ts'

const switchFor = {
  home: 'masonryHome',
  profile: 'masonryProfile',
  search: 'masonrySearch',
  history: 'masonryHistory',
  list: 'masonryLists',
} as const satisfies Record<FeedKind, keyof Settings>

// X's page is a centred box that sets the main column's width in a variable; the sidebar is an
// aside next to <main>. On a masonry page the main column takes the sidebar's place too.
const CSS = `
html.xrevamp-masonry body > div:has(main) { --x-main-column-width: 100% !important; }
html.xrevamp-masonry.xrevamp-wide body > div:has(main) { max-width: none !important; }
html.xrevamp-masonry :has(> main) > aside { display: none !important; }
html.xrevamp-masonry main { --x-timeline-max-width: none; }
/* A banner is 3:1 of its width: keep the height it has at X's 600px. */
html.xrevamp-masonry ${BANNER} { aspect-ratio: auto; height: 200px; }
html.xrevamp-masonry div:has(> ul.xrevamp-grid) { padding-inline: var(--xrevamp-gap); }
/* X places each item from its virtualizer's lane; X-Revamp only gives the lane its left and width. */
ul.xrevamp-grid { --xrevamp-column: calc((100% - (var(--xrevamp-lanes) - 1) * var(--xrevamp-gap)) / var(--xrevamp-lanes)); margin-top: var(--xrevamp-gap) !important; }
/* X sizes the list to its shortest lane (keepLanes): the longer lanes run on below it by this much. */
ul.xrevamp-grid { margin-bottom: var(--xrevamp-overhang, 0px); }
ul.xrevamp-grid > li[data-index] { width: var(--xrevamp-column) !important; left: calc(var(--xrevamp-lane, 0) * (var(--xrevamp-column) + var(--xrevamp-gap))) !important; }
ul.xrevamp-grid > li[data-key="${WIDE_ROW}"] { width: 100% !important; left: 0 !important; }
ul.xrevamp-grid > li > * { border: 1px solid rgb(128 128 128 / 0.28); border-radius: 16px; overflow: hidden; }
/* X's placeholder posts while a feed loads: the same cards in columns. CSS columns count them
   as columnsFor does: as many of at least the minimum width as fit. */
html.xrevamp-masonry main [role="status"] > div:has(> * [class*="skeleton"]) {
  columns: var(--xrevamp-card-min) auto; column-gap: var(--xrevamp-gap); padding: var(--xrevamp-gap) var(--xrevamp-gap) 0;
}
html.xrevamp-masonry main [role="status"] > div:has(> * [class*="skeleton"]) > * {
  break-inside: avoid; margin-bottom: var(--xrevamp-gap); border: 1px solid rgb(128 128 128 / 0.28); border-radius: 16px;
}
/* A card is narrow: each button takes the width its count needs instead of an equal share, and
   its hover pill is 6px from the icon instead of 10px. The row overhangs the text by the same 6px
   (X: 8px), so the first icon still lines up with the text. */
ul.xrevamp-grid ${ACTIONS} { margin-inline: -6px; width: calc(100% + 12px); }
ul.xrevamp-grid ${ACTIONS} > div { flex: 0 1 auto; }
ul.xrevamp-grid ${ACTIONS} :is(button, a) > span:has(> svg) { padding-inline: 6px; }
/* If it still runs out of room, drop the numbers that matter least: first the views, then the
   reposts. The icons always stay. Measured: every count fits in 310px, without the views in 275px. */
ul.xrevamp-grid ${ACTIONS} { container-type: inline-size; }
@container (width < 310px) { ul.xrevamp-grid ${ACTIONS} ${VIEWS} span[dir] { display: none; } }
@container (width < 275px) { ul.xrevamp-grid ${ACTIONS} [data-engagement-action="retweet"] span[dir] { display: none; } }
`

type Lanes = { lanes: number; gap: number } | null

/**
 * X makes a new virtualizer when the user comes back to a feed, with one lane and the sizes it
 * kept, and back from a post it makes one twice. Turning the lanes on after that throws the
 * sizes away and the page drifts, so every list of a masonry feed gets them from the start.
 * The caller asks only on a masonry feed; `want` is the last feed's lanes.
 */
export function restoredLanes(options: Virtualizer['options'], want: Lanes) {
  if (!want || options.lanes !== 1) return options
  return { ...options, ...want }
}

/** How many cards of at least `minWidth` px fit side by side in `width` px. */
export function columnsFor(width: number, minWidth: number, gap: number) {
  return Math.max(1, Math.floor((width + gap) / (minWidth + gap)))
}

/** Each card's lane and size by its key, for the feed's next list. */
export type Placement = { lanes: number; cards: Map<unknown, { lane: number; size: number }> }

export function placementOf(v: Virtualizer, lanes: number): Placement {
  const cards = new Map<unknown, { lane: number; size: number }>()
  for (const m of v.measurementsCache) if (m && m.key !== undefined && v.itemSizeCache?.has(m.key)) cards.set(m.key, { lane: m.lane, size: m.size })
  return { lanes, cards }
}

/**
 * Back on a feed X makes a new list, with the sizes it kept from a single column, and gives
 * each card the shortest lane again: the cards land in other columns than the user left them.
 * The lanes and sizes they had are handed back; X keeps a card's lane once it has one. A size
 * only once per card (`done`), as X measures the card again. Returns whether anything changed.
 */
export function seedPlacement(v: Virtualizer, saved: Placement | undefined, lanes: number, done: Set<unknown>) {
  if (!saved || saved.lanes !== lanes || !v.laneAssignments || !v.itemSizeCache) return false
  let changed = false
  v.measurementsCache.forEach((m, index) => {
    const card = m && saved.cards.get(m.key)
    if (!card) return
    if (v.laneAssignments!.get(index) !== card.lane) v.laneAssignments!.set(index, card.lane), (changed = true)
    if (done.has(m.key)) return
    done.add(m.key)
    if (v.itemSizeCache!.get(m.key) !== card.size) v.itemSizeCache!.set(m.key, card.size), (changed = true)
  })
  if (changed) v.itemSizeCacheVersion = (v.itemSizeCacheVersion ?? 0) + 1
  return changed
}

/**
 * How far the longest lane runs past the shortest one, in px. X asks for more posts when the
 * page nears the list's end, which is the longest lane's: the short lanes show blank till then.
 */
export function laneOverhang(measurements: Virtualizer['measurementsCache'], lanes: number) {
  const ends = new Array<number>(lanes).fill(0)
  for (const m of measurements) if (m) ends[m.lane] = Math.max(ends[m.lane] ?? 0, m.start + m.size)
  return Math.max(...ends) - Math.min(...ends)
}

type Measurement = NonNullable<Virtualizer['measurementsCache'][number]>

/**
 * X keeps the lanes by a card's place in the list, not by its key. When it puts an entry in or
 * takes one out, every card after it would get its neighbour's lane, and cards on screen jump far
 * away. So before X takes such options, each card's lane moves to its new place; a new card has
 * none yet, and X gives it the shortest lane.
 */
export function lanesFollowCards(v: Virtualizer, options: Virtualizer['options']) {
  const { count, getItemKey } = options as { count?: number; getItemKey?: (index: number) => unknown }
  if (!v.laneAssignments || !count || !getItemKey || !v.measurementsCache.length) return
  if (count === v.options.count && getItemKey === v.options.getItemKey) return
  const lanes = new Map(v.measurementsCache.map((m) => [m?.key, m?.lane]))
  for (let index = 0; index < count; index++) {
    const lane = lanes.get(getItemKey(index))
    if (lane === undefined) v.laneAssignments.delete(index)
    else v.laneAssignments.set(index, lane)
  }
}

/**
 * Whether X should move the page by a card's change of height. X moves it for every card above the
 * window, which is right in one column; in lanes a card moves only the cards below it in its own
 * lane, so only a card in the lane of the first one in the window (the one the user is at) counts.
 * Otherwise a new lane count, which measures every card again, moves the page by all lanes at once.
 */
export function movesPlace(card: Measurement, measurements: Virtualizer['measurementsCache'], offset: number, above: boolean) {
  if (!above) return false
  const at = measurements.find((m) => m && m.start >= offset)
  return !at || at.lane === card.lane
}

/**
 * Keeps `lanes` and `gap` on X's virtualizer: X passes its own options on every render, so they
 * are added back each time. Returns the setter; null gives X its own options back.
 * X asks for more posts as the page nears the list's end, from the list's total size: with lanes
 * that is the longest lane's end, and the short lanes stand blank till then. So X's total ends
 * with the shortest lane, and `overhang` gets the rest, which the list's height must add back.
 */
export function keepLanes(v: Virtualizer, changed: () => void, overhang: (px: number) => void = () => {}) {
  let want: Lanes = null
  let own = v.options
  const set = v.setOptions.bind(v)
  const total = v.getTotalSize?.bind(v)
  if (total) v.getTotalSize = () => {
    const rest = want ? laneOverhang(v.measurementsCache, want.lanes) : 0
    overhang(rest)
    return total() - rest
  }
  v.setOptions = (options) => {
    own = options
    if (want && want.lanes > 1) lanesFollowCards(v, options)
    // X's own rule, with the lane of the card added (movesPlace); X's own as is in one lane.
    v.shouldAdjustScrollPositionOnItemSizeChange = want && want.lanes > 1 ? (card, _delta, instance) => {
      const offset = instance.getScrollOffset()
      const above = instance.itemSizeCache?.has(card.key) ? card.start + card.size <= offset && instance.scrollDirection !== 'backward' : card.start < offset
      return movesPlace(card, instance.measurementsCache, offset, above)
    } : undefined
    // X's own lane mode ("estimate"): "measured" lost the place on return, as X keeps only part of its sizes.
    set(want ? {
      ...options, ...want,
      onChange: (instance, sync) => { options.onChange?.(instance, sync); changed() },
    } : options)
  }
  return (next: Lanes) => {
    want = next
    v.setOptions(own)
    v.notify?.(false) // X renders again with the new options
  }
}

export function installMasonry(store: Store) {
  let broken = false
  let active: {
    ul: HTMLElement; set: (next: Lanes) => void; v: Virtualizer; lanes: number; gap: number
    path: string; restoreUntil: number; restored: Set<unknown> // the cards placed as the user left the feed
  } | null = null
  // Or X's single-column list, laid out by masonry-list.ts.
  let column: { ul: HTMLElement; path: string; run: ReturnType<typeof columnMasonry> } | null = null
  const placements = new Map<string, Placement>() // by feed path, while the page lives
  const setters = new WeakMap<Virtualizer, ReturnType<typeof keepLanes>>()
  const placed = new WeakSet<Virtualizer>() // the lists that were given their last placement
  let queued = false
  let last: Lanes = null // the lanes of the last feed, for the next list X makes

  // The lane of each item, from the virtualizer's measurements.
  const placeItems = () => {
    queued = false
    if (!active) return
    if (Date.now() < active.restoreUntil) {
      // X renders the list again with the lanes; this runs again then.
      if (seedPlacement(active.v, placements.get(active.path), active.lanes, active.restored)) return active.v.notify?.(false)
    } else if (active.lanes > 1 && !document.documentElement.classList.contains('xrevamp-sheet') && pagePath() === active.path) {
      placements.set(active.path, placementOf(active.v, active.lanes))
    }
    for (const li of active.ul.children as HTMLCollectionOf<HTMLElement>) {
      const lane = String(active.v.measurementsCache[Number(li.dataset.index)]?.lane ?? 0)
      if (li.style.getPropertyValue('--xrevamp-lane') !== lane) li.style.setProperty('--xrevamp-lane', lane)
    }
    findAt()
  }
  const queuePlace = () => {
    if (!queued) (queued = true), requestAnimationFrame(placeItems)
  }
  const items = new MutationObserver(queuePlace)

  // The post the user is at: the earliest one that starts inside the window. Taken while the page
  // scrolls, because by the time the list's new width is seen the cards have moved already. The
  // earliest rather than the highest, so switching back keeps the same post.
  let at: { index: number; top: number } | undefined
  let hold = 0 // until when `at` is held in its place on screen, after the list's width changed
  const findAt = () => {
    if (!active || Date.now() < hold) return
    at = undefined
    for (const li of active.ul.children as HTMLCollectionOf<HTMLElement>) {
      const top = li.getBoundingClientRect().top
      const index = Number(li.dataset.index)
      if (top >= 0 && top < innerHeight && li.offsetHeight > 0 && (!at || index < at.index)) at = { index, top }
    }
  }
  addEventListener('scroll', () => requestAnimationFrame(findAt), { passive: true })
  for (const type of ['wheel', 'keydown', 'pointerdown', 'touchstart']) addEventListener(type, () => {
    hold = 0
    if (active) active.restoreUntil = 0
  }, { passive: true })
  // The cards settle as X measures their new heights, some seconds later: keep the post in place until the user moves the page.
  const keepAt = () => {
    if (!active || !at || Date.now() > hold) return
    const li = active.ul.querySelector<HTMLElement>(`:scope > li[data-index="${at.index}"]`)
    // Not rendered at this scroll: where X will put it, as its items are moved down from the list's top.
    const start = active.v.measurementsCache[at.index]?.start
    const top = li ? li.getBoundingClientRect().top
      : start === undefined ? at.top
      : active.ul.getBoundingClientRect().top + start - (Number(active.v.options.scrollMargin) || 0)
    if (Math.abs(top - at.top) >= 1) scrollBy(0, top - at.top)
    requestAnimationFrame(keepAt)
  }
  let width = 0

  const fit = () => {
    if (column) {
      if (pagePath() !== column.path) return // on the way to another page: see sync
      const { cardMinWidth, cardGap } = store.get()
      const lanes = columnsFor(column.ul.clientWidth, cardMinWidth, cardGap)
      column.ul.style.setProperty('--xrevamp-lanes', String(lanes))
      return column.run.fit(lanes, cardGap)
    }
    if (!active) return
    if (pagePath() !== active.path) return // on the way to another page: see sync
    const { cardMinWidth, cardGap } = store.get()
    if (width && active.ul.clientWidth !== width && at && Date.now() > hold) {
      hold = Date.now() + 10000
      requestAnimationFrame(keepAt)
    }
    width = active.ul.clientWidth
    // The list's width comes from CSS alone, so this does not change it.
    const lanes = columnsFor(active.ul.clientWidth, cardMinWidth, cardGap)
    active.ul.style.setProperty('--xrevamp-lanes', String(lanes))
    if (lanes === active.lanes && cardGap === active.gap) return
    Object.assign(active, { lanes, gap: cardGap })
    last = { lanes, gap: cardGap }
    active.set(last)
    queuePlace()
  }
  const resizes = new ResizeObserver(fit)

  const stop = () => {
    const ul = active?.ul ?? column?.ul
    if (!ul) return
    resizes.disconnect()
    if (active) items.disconnect(), active.set(null)
    column?.run.stop()
    ul.classList.remove('xrevamp-grid')
    ul.style.removeProperty('--xrevamp-overhang')
    for (const li of ul.children as HTMLCollectionOf<HTMLElement>) li.style.removeProperty('--xrevamp-lane')
    active = column = null
    at = undefined
    width = hold = 0
  }

  const masonryHere = () => {
    const kind = feedKind(pagePath())
    const values = store.get()
    return values.enabled && kind !== null && kind !== 'keep' && values[switchFor[kind]]
  }

  const sync = () => {
    const kind = feedKind(pagePath())
    const values = store.get()
    const root = document.documentElement
    root.classList.toggle('xrevamp-wide', values.enabled && values.wideLayout)
    // A layer above the feed, or X-Revamp's popup of a post: X keeps the feed mounted behind it, so
    // its lanes stay; one lane meanwhile would size every card again and lose the place on return.
    if (kind === 'keep' || root.classList.contains('xrevamp-sheet')) return
    // On the way to another page X keeps the feed until that page has loaded, then saves the feed's
    // sizes and scroll position for the way back. Turned to one lane or narrowed meanwhile, the
    // feed would be saved in one lane, and coming back X scrolls to that lane's place, far off.
    const current = active ?? column
    if (current && values.enabled && pagePath() !== current.path && current.ul.isConnected) return
    root.style.setProperty('--xrevamp-gap', `${values.cardGap}px`)
    root.style.setProperty('--xrevamp-card-min', `${values.cardMinWidth}px`)
    const wanted = values.enabled && kind !== null && values[switchFor[kind]]
    const ul = wanted ? document.querySelector<HTMLElement>(TIMELINE) : null
    if (ul && ul === current?.ul) return fit()
    stop()
    // X serves either list (ADR-0004, ADR-0005): its TanStack list in lanes, or its single column
    // laid out by X-Revamp. Only the single column's items have keys.
    const li = ul?.querySelector<HTMLElement>(':scope > li[data-key]') ?? (ul?.firstElementChild as HTMLElement | null | undefined)
    const v = li ? findVirtualizer(li) : null
    const list = li && !v && li.dataset.key ? findList(li) : null
    // X changed its internals: leave its single column (ADR-0004). Checked again on the next page.
    if (li && !v && !list && !broken) console.warn('[X-Revamp] masonry is off: the timeline list was not found')
    broken = !!li && !v && !list
    // Wide before the list arrives, so the page does not jump.
    root.classList.toggle('xrevamp-masonry', wanted && !broken)
    if (ul && list) {
      column = { ul, path: pagePath(), run: columnMasonry(ul, list, findList) }
      ul.classList.add('xrevamp-grid')
      resizes.observe(ul)
      return fit()
    }
    if (!ul || !v) return
    interceptOptions(v, (options) => (masonryHere() ? restoredLanes(options, last) : options))
    if (!setters.has(v)) setters.set(v, keepLanes(v, queuePlace, (px) => {
      const value = `${px}px`
      if (active?.v === v && active.ul.style.getPropertyValue('--xrevamp-overhang') !== value) active.ul.style.setProperty('--xrevamp-overhang', value)
    }))
    const restoring = !placed.has(v)
    placed.add(v)
    active = { ul, v, set: setters.get(v)!, lanes: 0, gap: -1, path: pagePath(), restoreUntil: restoring ? Date.now() + 10000 : 0, restored: new Set() }
    ul.classList.add('xrevamp-grid')
    items.observe(ul, { childList: true, subtree: true, attributeFilter: ['data-index'] })
    resizes.observe(ul)
    fit()
  }

  addStyle(CSS)
  onPageChange(sync)
  store.subscribe(queuePageCheck)

  // X restores the feed's position itself; a popup can close once the page is back there.
  const isReadingPositionReady = (top: number) => !!(active ?? column)?.ul.isConnected && Math.abs(scrollY - top) < 4
  return { isBroken: () => broken, isReadingPositionReady }
}
