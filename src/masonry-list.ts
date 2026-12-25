import type { Store } from './settings.ts'
import type { ListProps } from './x.ts'

// The masonry on X's single-column list, which X served instead of its TanStack list on 2026-12-16
// (ADR-0005). masonry.ts picks this when it finds that list.

const OVERSCAN = 20 // items X keeps drawn past the window; its own is 6
/** X's row above the feed, such as "Show 88 posts": it spans the lanes. */
export const WIDE_ROW = 'leading-row'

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

/**
 * Lays out `ul` in lanes on X's single-column list, from now until stop(). fit() takes the lane
 * count and gap; `findList` finds the list's current props from one of its items.
 */
export function columnMasonry(ul: HTMLElement, first: ListProps, findList: (item: HTMLElement) => ListProps | null) {
  let list = first
  let lanes = 0, gap = -1
  const heights = new Map<string, number>() // each card's height by its item key, while the page lives
  let watched = new WeakSet<Element>()

  // The cards' lanes and sizes, from the heights of the cards drawn now and the last ones seen.
  const layout = () => {
    // Left or hidden behind a page above it, every card measures 0: keep the heights they had.
    if (!lanes || !ul.getClientRects().length) return
    const items = ul.children as HTMLCollectionOf<HTMLElement>
    const keyed = [...items].find((li) => li.dataset.key)
    list = (keyed && findList(keyed)) || list
    for (const li of items) {
      const card = li.firstElementChild
      if (!li.dataset.key || !card) continue
      heights.set(li.dataset.key, card.getBoundingClientRect().height)
      // Observing a card again would report it again, and lay out again, for ever.
      if (!watched.has(card)) watched.add(card), cards.observe(card)
    }
    const keys = list.items.map((item, i) => String(list.getItemKey(item, i)))
    const placed = place(keys.map((key, i) => heights.get(key) ?? list.estimateSize(list.items[i], i)), lanes, gap, devicePixelRatio || 1, keys.map((key) => key === WIDE_ROW))
    const index = new Map(keys.map((key, i) => [key, i]))
    for (const li of items) {
      const i = index.get(li.dataset.key ?? '')
      if (i === undefined) continue
      const size = `${placed.sizes[i]}px`, lane = String(placed.lanes[i])
      if (li.style.height !== size) li.style.height = size
      if (li.style.getPropertyValue('--xrevamp-lane') !== lane) li.style.setProperty('--xrevamp-lane', lane)
    }
    const overhang = `${placed.overhang}px`
    if (ul.style.getPropertyValue('--xrevamp-overhang') !== overhang) ul.style.setProperty('--xrevamp-overhang', overhang)
  }
  // X measures an item's size in the frame it draws it: lay out right away, not on the next frame.
  const rows = new MutationObserver(layout)
  const keys = new MutationObserver(layout)
  const cards = new ResizeObserver(layout)

  // A tall card starts long before the items beside it: X keeps more items above the window drawn.
  if (list.overscan) {
    list.overscan.idle = Math.max(list.overscan.idle ?? 0, OVERSCAN)
    if (list.overscan.raised) list.overscan.raised.idle = Math.max(list.overscan.raised.idle ?? 0, OVERSCAN)
  }
  rows.observe(ul, { childList: true })
  keys.observe(ul, { subtree: true, attributeFilter: ['data-key'] })

  return {
    fit(nextLanes: number, nextGap: number) {
      if (nextLanes === lanes && nextGap === gap) return
      lanes = nextLanes, gap = nextGap
      layout()
    },
    stop() {
      for (const observer of [rows, keys, cards]) observer.disconnect()
      watched = new WeakSet()
      for (const li of ul.children as HTMLCollectionOf<HTMLElement>) li.style.removeProperty('height')
    },
  }
}
