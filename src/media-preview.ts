import { addCaptions } from './captions.ts'
import { t } from './i18n.ts'
import { createMediaToolbox } from './media-download.ts'
import { addStyle } from './page.ts'
import type { Store } from './settings.ts'
import { MEDIA_TILE, POST, postId, readPost, relaySource } from './x.ts'

const CSS = `
html:has(> body > dialog.xrevamp-media-preview[open]) { overflow:hidden !important; scrollbar-gutter:auto !important; }
.xrevamp-media-preview { position:fixed; inset:0; box-sizing:border-box; max-width:none; max-height:none; margin:auto; padding:0; border:0; color:white; }
.xrevamp-media-preview[open] { --counter-height:48px; display:grid; grid-template-rows:minmax(0, 1fr) var(--counter-height); }
.xrevamp-media-track { grid-row:1; display:flex; min-width:0; min-height:0; overflow:auto hidden; direction:ltr; overscroll-behavior-x:contain; scroll-snap-type:x mandatory; scrollbar-width:none; }
.xrevamp-media-track > * { flex:0 0 100%; min-width:0; width:100%; height:100%; object-fit:contain; scroll-snap-align:center; }
.xrevamp-media-track > div { position:relative; }
.xrevamp-media-track > div > video { width:100%; height:100%; object-fit:contain; }
/* A bar another extension adds next to a video, at its top left: kept off the close button. */
.xrevamp-media-track > div > div:not([id]) { position:absolute !important; inset:0 0 auto 44px !important; }
.xrevamp-media-preview button { position:absolute; grid-row:1; align-self:center; display:grid; place-items:center; width:36px; height:36px; padding:0; border:0; border-radius:50%; background:rgb(0 0 0 / 75%); color:white; cursor:pointer; }
.xrevamp-media-preview button svg { display:block; width:20px; height:20px; fill:currentColor; }
.xrevamp-media-preview button:hover { background:rgb(48 48 48 / 90%); }
.xrevamp-media-preview .close { top:12px; left:12px; }
.xrevamp-media-preview :is(.prev, .next) { top:calc((100% - var(--counter-height)) / 2); transform:translateY(-50%); }
.xrevamp-media-preview .prev { left:12px; }
.xrevamp-media-preview .next { right:12px; }
.xrevamp-media-preview output { grid-row:2; place-self:center; font:14px/1.4 sans-serif; outline:none; }
`

type Media = { kind: 'photo' | 'video'; url: string; alt: string; poster?: string; loop?: boolean; playlist?: string }
type Entity = { type?: string; media_url_https?: string; ext_alt_text?: string; video_info?: { variants?: { content_type?: string; url?: string; bitrate?: number }[] } }

// X has already supplied these media URLs with the post. Never reuse a blob URL:
// the inline player owns its MediaSource and cannot share it with a second player.
export function entityMedia(entity: Entity): Media | undefined {
  const poster = entity?.media_url_https
  if (typeof poster !== 'string' || !poster.startsWith('https://')) return
  if (entity.type === 'photo') return { kind: 'photo', url: poster, alt: entity.ext_alt_text ?? '' }
  const variants = entity.video_info?.variants
  if (!Array.isArray(variants)) return
  const best = variants.filter(v => v?.content_type === 'video/mp4' && typeof v.url === 'string' && v.url.startsWith('https://'))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]
  // The MP4 has no captions; X's playlist of the same video lists them.
  const playlist = variants.find(v => v?.content_type === 'application/x-mpegURL' && v.url?.startsWith('https://'))?.url
  if (best?.url) return { kind: 'video', url: best.url, alt: '', poster, loop: entity.type === 'animated_gif', ...(playlist && { playlist }) }
}

export function mediaTarget(target: EventTarget | null): Element | null {
  if (!(target instanceof Element) || !target.closest(`main ${POST}`)) return null
  return target.closest(MEDIA_TILE)
}

/** The media of the post a tile is in, from X's store, and which one the tile is. */
function gallery(hit: Element) {
  const group = hit.closest(POST)
  const id = postId(hit)
  const source = relaySource()
  const post = id && source ? readPost(source, id) : null
  if (!group || !post) return
  const tiles = [...group.querySelectorAll(MEDIA_TILE)].filter((tile) => tile.closest(POST) === group)
  const number = hit.getAttribute('href')?.match(/\/(?:photo|video)\/(\d+)(?:[?#]|$)/)?.[1]
  const index = number ? Number(number) - 1 : tiles.indexOf(hit)
  const items = (post.media as Entity[]).map(entityMedia)
  const selected = items[index]
  if (!selected) return
  // The large photo, as X's viewer shows it.
  const media = items.filter((m): m is Media => !!m).map((m) => (m.kind === 'photo' && !m.url.includes('?') ? { ...m, url: `${m.url}?name=large` } : m))
  return { media, index: items.filter(Boolean).indexOf(selected), ctx: { authorID: post.screenName, tweetID: post.id, date: post.createdAt } }
}

export function installMediaPreview(store: Store) {
  addStyle(CSS)
  let dialog: HTMLDialogElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Element | null = null
  let pendingVideo: HTMLVideoElement | null = null
  let dismissed: WeakRef<Element> | undefined
  const cancel = () => { clearTimeout(timer); pending = null; pendingVideo = null }
  const open = (hit: Element) => {
    cancel()
    const data = gallery(hit)
    if (dialog || !data) return false
    const { media } = data
    const sourceTime = hit.querySelector('video')?.currentTime ?? 0
    const selectedIndex = data.index
    let index = data.index
    const box = document.createElement('dialog')
    box.className = 'xrevamp-media-preview'
    box.setAttribute('aria-label', t('mediaPreview'))
    const button = (name: 'close' | 'previousMedia' | 'nextMedia', path: string, cls: string, action: () => void) => {
      const b = document.createElement('button')
      b.type = 'button'; b.className = cls
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
      b.setAttribute('aria-label', t(name))
      b.onclick = action
      box.append(b)
    }
    const track = document.createElement('div')
    track.className = 'xrevamp-media-track'
    box.append(track)
    const counter = document.createElement('output')
    // Start on the slide count so arrow navigation doesn't highlight Close.
    counter.tabIndex = -1
    counter.autofocus = true
    box.append(counter)
    const slides = media.map((item, slideIndex) => {
      const content = document.createElement(item.kind === 'video' ? 'video' : 'img')
      if (content instanceof HTMLVideoElement) {
        content.controls = true; content.playsInline = true; content.muted = true
        content.loop = !!item.loop
        content.preload = 'none'
        if (item.poster) content.poster = item.poster
        if (slideIndex === selectedIndex && sourceTime > 0) {
          const resume = () => { content.currentTime = sourceTime }
          content.addEventListener('loadedmetadata', resume, { once: true })
          try { content.currentTime = sourceTime } catch { /* metadata is not ready */ }
        }
      } else {
        content.alt = item.alt
        content.loading = 'lazy'
      }
      content.src = item.url
      if (content instanceof HTMLVideoElement) {
        const { playlist } = item
        if (playlist) content.addEventListener('play', () => void addCaptions(content, playlist).catch(e => console.warn('[X-Revamp] no captions:', e)), { once: true })
        // Immersive Translate puts its captions next to a video in a box with X's old name.
        const player = document.createElement('div')
        player.dataset.testid = 'videoComponent'
        player.append(content)
        track.append(player)
      } else track.append(content)
      return content
    })
    const select = (next: number) => {
      const previous = slides[index]
      if (previous instanceof HTMLVideoElement) previous.pause()
      toolbox.reset()
      index = next
      const active = slides[index]
      if (active instanceof HTMLVideoElement) void active.play().catch(() => {})
      counter.textContent = `${index + 1} / ${media.length}`
    }
    const toolbox = createMediaToolbox({
      store,
      surface: track,
      getTarget: () => slides[index] ?? null,
      getCurrent: () => media[index] ? { item: { kind: media[index].kind, url: media[index].url }, index } : undefined,
      getAll: () => media.map(m => ({ kind: m.kind, url: m.url })),
      getContext: () => data.ctx,
    })
    box.append(toolbox.element)
    toolbox.sync()
    const show = (step: number) => {
      const next = (index + step + media.length) % media.length
      track.scrollLeft = next * track.clientWidth
      select(next)
    }
    track.onscroll = () => {
      if (!track.clientWidth || !box.open) return
      const next = Math.max(0, Math.min(media.length - 1, Math.round(track.scrollLeft / track.clientWidth)))
      if (next !== index) select(next)
    }
    button('close', 'M10.59 12L4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z', 'close', () => box.close())
    if (media.length > 1) {
      button('previousMedia', 'M7.414 13l5.043 5.04-1.414 1.42L3.586 12l7.457-7.46 1.414 1.42L7.414 11H21v2H7.414z', 'prev', () => show(-1))
      button('nextMedia', 'M12.957 4.54L20.414 12l-7.457 7.46-1.414-1.42L16.586 13H3v-2h13.586l-5.043-5.04 1.414-1.42z', 'next', () => show(1))
    }
    box.onclick = e => {
      if (e.target !== box) return
      const r = box.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) box.close()
    }
    box.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.close() }
      else if (media.length > 1 && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault(); e.stopPropagation(); show(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    box.onclose = () => {
      dismissed = new WeakRef(hit)
      // The card's video continues from where the preview stopped, as the preview started from the card.
      const watched = slides[selectedIndex]
      const cardVideo = hit.querySelector('video')
      if (watched instanceof HTMLVideoElement && watched.readyState > 0 && cardVideo) {
        const time = watched.currentTime
        if (cardVideo.readyState > 0) cardVideo.currentTime = time
        else cardVideo.addEventListener('loadedmetadata', () => { cardVideo.currentTime = time }, { once: true })
      }
      for (const video of track.querySelectorAll('video')) {
        video.pause(); video.removeAttribute('src'); video.load()
      }
      box.remove()
      dialog = undefined
    }
    dialog = box
    hit.closest(POST)?.querySelectorAll('video').forEach(v => v.pause())
    document.body.append(box)
    box.showModal()
    show(0)
    return true
  }
  const modifiedClick = (e: MouseEvent) => {
    const s = store.get()
    if (!s.enabled || !s.mediaCtrlPreview || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || (e.type === 'click' && e.button !== 0)) return
    const hit = mediaTarget(e.target)
    if (hit && open(hit)) { e.preventDefault(); e.stopImmediatePropagation() }
  }
  addEventListener('click', modifiedClick, true)
  addEventListener('contextmenu', modifiedClick, true) // macOS may report Ctrl + click as a context menu.
  addEventListener('pointerover', e => {
    const s = store.get()
    if (!s.enabled || s.mediaHoverPreview <= 0 || dialog || e.pointerType !== 'mouse') return
    const hit = mediaTarget(e.target)
    if (hit === pending && hit) return
    cancel()
    if (hit && dismissed?.deref() === hit) return
    dismissed = undefined
    if (!hit) return
    pending = hit
    const video = hit.querySelector('video')
    if (video && gallery(hit)) {
      pendingVideo = video
    }
    timer = setTimeout(() => {
      if (hit.isConnected && hit.matches(':hover') && document.visibilityState === 'visible') open(hit)
      else cancel()
    }, Math.min(5000, s.mediaHoverPreview))
  }, true)
  addEventListener('pointerout', e => { if (pending && mediaTarget(e.relatedTarget) !== pending) cancel() }, true)
  for (const type of ['scroll', 'pointerdown', 'blur']) addEventListener(type, cancel, true)
  addEventListener('popstate', () => { cancel(); dialog?.close() })
  store.subscribe(s => { cancel(); if (!s.enabled || (s.mediaHoverPreview <= 0 && !s.mediaCtrlPreview)) dialog?.close() })
  return {
    isOpen: () => !!dialog,
    waitingForVideo: (video: HTMLMediaElement) => video === pendingVideo,
    /** Opens the preview at a photo or video of a post on the page; false when it has none. */
    open: (element: Element) => {
      const hit = mediaTarget(element)
      return !!hit && open(hit)
    },
  }
}
