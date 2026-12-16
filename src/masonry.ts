import { addStyle, onPageChange, queuePageCheck } from './page.ts'
import { feedKind, pagePath, type FeedKind } from './route.ts'
import type { Settings, Store } from './settings.ts'
import { ACTIONS, BANNER, findList, type ListProps, TIMELINE, VIEWS } from './x.ts'

const OVERSCAN = 20 // items X keeps drawn past the window; its own is 6
// X's row above the feed, such as "Show 88 posts": it spans the lanes.
const WIDE_ROW = 'leading-row'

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
html.xnote-masonry body > div:has(main) { --x-main-column-width: 100% !important; }
html.xnote-masonry.xnote-wide body > div:has(main) { max-width: none !important; }
html.xnote-masonry :has(> main) > aside { display: none !important; }
html.xnote-masonry main { --x-timeline-max-width: none; }
/* A banner is 3:1 of its width: keep the height it has at X's 600px. */
html.xnote-masonry ${BANNER} { aspect-ratio: auto; height: 200px; }
html.xnote-masonry div:has(> ul.xnote-grid) { padding-inline: var(--xnote-gap); }
/* X places each item at its top; xnote gives the item its lane's left and width (place()). */
ul.xnote-grid { --xnote-column: calc((100% - (var(--xnote-lanes) - 1) * var(--xnote-gap)) / var(--xnote-lanes)); margin-top: var(--xnote-gap) !important; }
/* X sizes the list to its shortest lane (place()): the longer lanes run on below it by this much. */
ul.xnote-grid { margin-bottom: var(--xnote-overhang, 0px); }
ul.xnote-grid > li[data-index] { width: var(--xnote-column) !important; left: calc(var(--xnote-lane, 0) * (var(--xnote-column) + var(--xnote-gap))) !important; }
ul.xnote-grid > li[data-key="${WIDE_ROW}"] { width: 100% !important; left: 0 !important; }
ul.xnote-grid > li > * { border: 1px solid rgb(128 128 128 / 0.28); border-radius: 16px; overflow: hidden; }
/* X's placeholder posts while a feed loads: the same cards in columns. CSS columns count them
   as columnsFor does: as many of at least the minimum width as fit. */
html.xnote-masonry main [role="status"] > div:has(> * [class*="skeleton"]) {
  columns: var(--xnote-card-min) auto; column-gap: var(--xnote-gap); padding: var(--xnote-gap) var(--xnote-gap) 0;
}
html.xnote-masonry main [role="status"] > div:has(> * [class*="skeleton"]) > * {
  break-inside: avoid; margin-bottom: var(--xnote-gap); border: 1px solid rgb(128 128 128 / 0.28); border-radius: 16px;
}
/* A card is narrow: each button takes the width its count needs instead of an equal share, and
   its hover pill is 6px from the icon instead of 10px. The row overhangs the text by the same 6px
   (X: 8px), so the first icon still lines up with the text. */
ul.xnote-grid ${ACTIONS} { margin-inline: -6px; width: calc(100% + 12px); }
ul.xnote-grid ${ACTIONS} > div { flex: 0 1 auto; }
ul.xnote-grid ${ACTIONS} :is(button, a) > span:has(> svg) { padding-inline: 6px; }
/* If it still runs out of room, drop the numbers that matter least: first the views, then the
   reposts. The icons always stay. Measured: every count fits in 310px, without the views in 275px. */
ul.xnote-grid ${ACTIONS} { container-type: inline-size; }
@container (width < 310px) { ul.xnote-grid ${ACTIONS} ${VIEWS} span[dir] { display: none; } }
@container (width < 275px) { ul.xnote-grid ${ACTIONS} [data-engagement-action="retweet"] span[dir] { display: none; } }
`

/** How many cards of at least `minWidth` px fit side by side in `width` px. */
export function columnsFor(width: number, minWidth: number, gap: number) {
  return Math.max(1, Math.floor((width + gap) / (minWidth + gap)))
}

/**
 * The masonry as X's single-column list can draw it (ADR-0005). X puts each item at the sum of
 * the sizes before it, each rounded up to a device pixel. Each card goes to the shortest lane, so
 * the cards' tops never go down: an item's size is how far the next one starts below it, and its
 * card runs on past that. A hidden card (height 0) sits where the next one starts. The list ends
 * with the shortest lane, so X asks for more posts before a short lane runs out; the longer lanes
 * run on below it by `overhang`. Sizes and overhang are in CSS px.
 */
export function place(heights: readonly number[], lanes: number, gap: number, dpr: number, wide: readonly boolean[] = []) {
  const px = (css: number) => Math.ceil(css * dpr - 1e-6) // device px
  const ends = new Array<number>(lanes).fill(0)
  const tops: number[] = [], lane: number[] = []
  let last = -1 // the top of the last card shown
  heights.forEach((height, index) => {
    if (!(height > 0)) return void (tops.push(NaN), lane.push(0))
    let l = 0
    for (let i = 1; i < lanes; i++) if (ends[i]! < ends[l]!) l = i
    // A wide row starts below every lane, and every lane goes on below it.
    const below = wide[index] ? Math.max(...ends) : ends[l]!
    // One device pixel below the last card at least: X shows an item only once it has a size.
    const top = last < 0 ? below : Math.max(below, last + 1)
    if (wide[index]) ends.fill(top + px(height + gap))
    else ends[l] = top + px(height + gap)
    tops.push(top); lane.push(wide[index] ? 0 : l); last = top
  })
  const end = Math.max(Math.min(...ends), last + 1)
  for (let i = tops.length - 1, next = end; i >= 0; i--) Number.isNaN(tops[i]) ? (tops[i] = next) : (next = tops[i]!)
  const sizes = tops.map((top, i) => ((tops[i + 1] ?? end) - top) / dpr)
  return { lanes: lane, sizes, overhang: (Math.max(...ends) - end) / dpr }
}

export function installMasonry(store: Store) {
  let broken = false
  let active: { ul: HTMLElement; list: ListProps; path: string; lanes: number; gap: number } | null = null
  const heights = new Map<string, number>() // each card's height by its item key, while the page lives

  // The cards' lanes and sizes, from the heights of the cards drawn now and the last ones seen.
  const layout = () => {
    if (!active) return
    const { ul } = active
    // Left or hidden behind a page above it, every card measures 0: keep the heights they had.
    if (!ul.getClientRects().length) return
    const items = ul.children as HTMLCollectionOf<HTMLElement>
    const first = [...items].find((li) => li.dataset.key)
    const list = (first && findList(first)) || active.list
    active.list = list
    for (const li of items) {
      const card = li.firstElementChild
      if (!li.dataset.key || !card) continue
      heights.set(li.dataset.key, card.getBoundingClientRect().height)
      // Observing a card again would report it again, and lay out again, for ever.
      if (!watched.has(card)) watched.add(card), cards.observe(card)
    }
    const keys = list.items.map((item, i) => String(list.getItemKey(item, i)))
    const placed = place(keys.map((key, i) => heights.get(key) ?? list.estimateSize(list.items[i], i)), active.lanes, active.gap, devicePixelRatio || 1, keys.map((key) => key === WIDE_ROW))
    const index = new Map(keys.map((key, i) => [key, i]))
    for (const li of items) {
      const i = index.get(li.dataset.key ?? '')
      if (i === undefined) continue
      const size = `${placed.sizes[i]}px`, lane = String(placed.lanes[i])
      if (li.style.height !== size) li.style.height = size
      if (li.style.getPropertyValue('--xnote-lane') !== lane) li.style.setProperty('--xnote-lane', lane)
    }
    const overhang = `${placed.overhang}px`
    if (ul.style.getPropertyValue('--xnote-overhang') !== overhang) ul.style.setProperty('--xnote-overhang', overhang)
  }
  // X measures an item's size in the frame it draws it: lay out right away, not on the next frame.
  const rows = new MutationObserver(layout)
  const keys = new MutationObserver(layout)
  const cards = new ResizeObserver(layout)
  let watched = new WeakSet<Element>()

  const fit = () => {
    if (!active || pagePath() !== active.path) return // on the way to another page: see sync
    const { cardMinWidth, cardGap } = store.get()
    const lanes = columnsFor(active.ul.clientWidth, cardMinWidth, cardGap)
    active.ul.style.setProperty('--xnote-lanes', String(lanes))
    if (lanes === active.lanes && cardGap === active.gap) return
    Object.assign(active, { lanes, gap: cardGap })
    layout()
  }
  const resizes = new ResizeObserver(fit)

  const stop = () => {
    if (!active) return
    for (const observer of [rows, keys, cards, resizes]) observer.disconnect()
    watched = new WeakSet()
    active.ul.classList.remove('xnote-grid')
    active.ul.style.removeProperty('--xnote-overhang')
    for (const li of active.ul.children as HTMLCollectionOf<HTMLElement>) li.style.removeProperty('--xnote-lane'), li.style.removeProperty('height')
    active = null
  }

  const sync = () => {
    const kind = feedKind(pagePath())
    const values = store.get()
    const root = document.documentElement
    root.classList.toggle('xnote-wide', values.enabled && values.wideLayout)
    // A layer above the feed, or xnote's popup of a post: X keeps the feed mounted behind it, so
    // its lanes stay; one lane meanwhile would size every card again and lose the place on return.
    if (kind === 'keep' || root.classList.contains('xnote-sheet')) return
    // On the way to another page X keeps the feed until that page has loaded, then saves the feed's
    // sizes and scroll position for the way back. Turned to one lane or narrowed meanwhile, the
    // feed would be saved in one lane, and coming back X scrolls to that lane's place, far off.
    if (active && values.enabled && pagePath() !== active.path && active.ul.isConnected) return
    root.style.setProperty('--xnote-gap', `${values.cardGap}px`)
    root.style.setProperty('--xnote-card-min', `${values.cardMinWidth}px`)
    const wanted = values.enabled && kind !== null && values[switchFor[kind]]
    const ul = wanted ? document.querySelector<HTMLElement>(TIMELINE) : null
    if (ul && ul === active?.ul) return fit()
    stop()
    const first = ul?.querySelector<HTMLElement>(':scope > li[data-key]')
    const list = first ? findList(first) : null
    // X changed its internals: leave its single column (ADR-0004). Checked again on the next page.
    if (first && !list && !broken) console.warn('[xnote] masonry is off: the timeline list was not found')
    broken = !!first && !list
    // Wide before the list arrives, so the page does not jump.
    root.classList.toggle('xnote-masonry', wanted && !broken)
    if (!ul || !list) return
    // A tall card starts long before the items beside it: X keeps more items above the window drawn.
    if (list.overscan) {
      list.overscan.idle = Math.max(list.overscan.idle ?? 0, OVERSCAN)
      if (list.overscan.raised) list.overscan.raised.idle = Math.max(list.overscan.raised.idle ?? 0, OVERSCAN)
    }
    active = { ul, list, path: pagePath(), lanes: 0, gap: -1 }
    ul.classList.add('xnote-grid')
    rows.observe(ul, { childList: true })
    keys.observe(ul, { subtree: true, attributeFilter: ['data-key'] })
    resizes.observe(ul)
    fit()
  }

  addStyle(CSS)
  onPageChange(sync)
  store.subscribe(queuePageCheck)

  // X restores the feed's position itself; a popup can close once the page is back there.
  const isReadingPositionReady = (top: number) => !!active?.ul.isConnected && Math.abs(scrollY - top) < 4
  return { isBroken: () => broken, isReadingPositionReady }
}
