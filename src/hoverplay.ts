import { onPageChange } from './page.ts'
import type { Store } from './settings.ts'
import type { installMediaPreview } from './media-preview.ts'
import { groupVideo, TIMELINE_ITEM, type GroupVideo, type VideoGroup } from './x.ts'

// A card of the masonry: an item of X's list while the masonry is on.
const CARD = `html.xrevamp-masonry ${TIMELINE_ITEM}`

/**
 * Which video plays by itself in lanes: the one nearest the middle of the window, up and down
 * only; at the top of the page, the highest. X adds the distance across too, which in lanes makes
 * a video of the right lane lose to any of the left one.
 */
export function nearestInLanes(boxes: { top: number; bottom: number }[], height: number, atTop: boolean) {
  const distance = (box: { top: number; bottom: number }) => (atTop ? Math.abs(box.top) : Math.abs((box.top + box.bottom) / 2 - height / 2))
  let best = -1
  boxes.forEach((box, index) => { if (best < 0 || distance(box) < distance(boxes[best]!)) best = index })
  return best
}

/** How much of a box is in the window, in percent, as X's visibility reports count it. */
function percentInView(box: Element) {
  const r = box.getBoundingClientRect()
  const shown = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
  return r.width * r.height > 0 ? (shown / (r.width * r.height)) * 100 : 0
}

/**
 * X plays the video nearest the window's middle, adding the distance across, which in lanes makes
 * a video of the right lane lose to any of the left one; that choice is private to X. Its group
 * only weighs the videos it was told are in view enough, so in the masonry it is told so of one
 * video alone, the one nearestInLanes() picks; the others are reported just under the mark.
 */
function playNearestInLanes() {
  const videos = (group?: VideoGroup) => [...document.querySelectorAll('html.xrevamp-masonry ul.xrevamp-grid video')]
    .map(groupVideo).filter((video): video is GroupVideo => !!video && (!group || video.group === group))
  const pick = (list: GroupVideo[]) => {
    const shown = list.filter((video) => percentInView(video.box) >= video.threshold)
    return shown[nearestInLanes(shown.map((video) => video.box.getBoundingClientRect()), innerHeight, scrollY <= 0)]
  }
  const below = (video: GroupVideo, percent: number) => Math.min(percent, video.threshold - 1)
  let report: VideoGroup['updateVisibility'] | undefined // X's own
  const picked = new WeakMap<VideoGroup, GroupVideo>()

  const patch = (group: VideoGroup) => {
    const proto = Object.getPrototypeOf(group) as VideoGroup
    if (report) return
    report = proto.updateVisibility
    proto.updateVisibility = function (this: VideoGroup, id, percent, rect) {
      const list = videos(this)
      const video = list.find((entry) => entry.id === id)
      const best = video && pick(list)
      return report!.call(this, id, video && best?.id !== id ? below(video, percent) : percent, rect)
    }
  }

  // The pick changes as the page scrolls, while X reports a video only as it crosses a mark.
  let queued = false
  const update = () => {
    queued = false
    const list = videos()
    if (!list.length) return
    patch(list[0]!.group)
    for (const group of new Set(list.map((video) => video.group))) {
      const mine = list.filter((video) => video.group === group)
      const best = pick(mine)
      const last = picked.get(group)
      if (!best || best.id === last?.id) continue
      picked.set(group, best)
      // The new one first: with the old one gone below the mark, X starts the only one left.
      report!.call(group, best.id, percentInView(best.box))
      if (last) report!.call(group, last.id, below(last, percentInView(last.box)))
    }
  }
  const queue = () => void (queued || ((queued = true), requestAnimationFrame(update)))
  addEventListener('scroll', queue, { passive: true })
  addEventListener('resize', queue)
  onPageChange(queue)
}

/**
 * In the masonry feed many videos are on screen at once, and X starts whichever is most in
 * view. Here a video plays only while the pointer is over its card: muted, one at a time.
 */
export function installHoverPlay(store: Store, preview: ReturnType<typeof installMediaPreview>) {
  playNearestInLanes()
  const on = () => store.get().enabled && store.get().hoverPlay > 0
  // A stationary pointer can outlive the feed when a detail page replaces it.
  let current: WeakRef<Element> | undefined
  let waitingForPreview = false
  let pending: Element | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  // X starts videos from script. A video in the feed may start only under the pointer, which
  // also covers a click on its play button. The refusal is the one browsers give to autoplay.
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    const card = this.closest(CARD)
    if ((on() && preview.waitingForVideo(this)) || (card && (preview.isOpen() || (on() && card !== current?.deref())))) {
      return Promise.reject(new DOMException('X-Revamp: videos play under the pointer', 'NotAllowedError'))
    }
    return play.call(this)
  }

  addEventListener(
    'mouseover',
    (event) => {
      const card = on() && event.target instanceof Element ? event.target.closest(CARD) : null
      const previous = current?.deref()
      const video = card?.querySelector('video')
      const wait = !!video && preview.waitingForVideo(video)
      if (card === previous && waitingForPreview === wait) return
      if (card === pending && wait === waitingForPreview) return
      clearTimeout(timer)
      pending = card
      waitingForPreview = wait
      previous?.querySelector('video')?.pause()
      if (!video || wait || preview.isOpen()) {
        video?.pause()
        current = undefined
        return
      }
      const delay = store.get().hoverPlay
      timer = setTimeout(() => {
        if (!on() || pending !== card || !card?.matches(':hover')) return
        current = new WeakRef(card)
        video.muted = true
        video.play().catch(() => {}) // not ready or removed: nothing to do
      }, delay)
    },
    true,
  )
  addEventListener('mouseout', event => {
    if (!(event.target instanceof Element)) return
    const card = event.target.closest(CARD)
    if (card && event.relatedTarget instanceof Node && card.contains(event.relatedTarget)) return
    if (card && card === pending) {
      clearTimeout(timer)
      pending = null
      card.querySelector('video')?.pause()
    }
    if (card && card === current?.deref()) {
      current = undefined
      card.querySelector('video')?.pause()
    }
  }, true)
}
