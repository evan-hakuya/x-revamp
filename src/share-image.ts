import { domToBlob } from 'modern-screenshot'
import { t, type MessageKey } from './i18n.ts'
import { cloneMenuItem } from './media-download.ts'
import { entityMedia } from './media-preview.ts'
import { addStyle, onPageChange } from './page.ts'
import type { Store } from './settings.ts'
import { ACTIONS, action, COMPOSE, icon, MEDIA_TILE, MENU, MENU_ITEM, menuPost, menuTrigger, POST, postActions, postId, QUOTE, readPost, relaySource, TIMELINE_ITEM, VIEWS } from './x.ts'

// "Share as image": a post's ··· menu opens a window with a copy of the post on the left and its
// options on the right. The copy is X's own DOM; modern-screenshot turns it into a PNG.

const WIDTH = 600 // X's single column: the image is this wide, at twice the resolution
const PICTURE =
  'M3 5.5C3 4.119 4.119 3 5.5 3h13C19.881 3 21 4.119 21 5.5v13c0 1.381-1.119 2.5-2.5 2.5h-13C4.119 21 3 19.881 3 18.5v-13zM5.5 5c-.276 0-.5.224-.5.5v9.086l3-3 3 3 5-5 3 3V5.5c0-.276-.224-.5-.5-.5h-13zM19 15.414l-3-3-5 5-3-3-3 3V18.5c0 .276.224.5.5.5h13c.276 0 .5-.224.5-.5v-3.086zM9.75 7C8.784 7 8 7.784 8 8.75s.784 1.75 1.75 1.75 1.75-.784 1.75-1.75S10.716 7 9.75 7z'
const CLOSE = 'M10.59 12 4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z'
const VIDEO_BOX = 'div:has(> video)'

type Toggle = 'shareReply' | 'shareRetweet' | 'shareLike' | 'shareViews' | 'shareBookmark' | 'shareShare'
// The same selectors as the hide switches in tweaks.ts.
export const BUTTONS: [Toggle, string][] = [
  ['shareReply', action('reply')],
  ['shareRetweet', action('retweet')],
  ['shareLike', action('like')],
  ['shareViews', `> div:has(> ${VIEWS})`],
  ['shareBookmark', action('bookmark')],
  ['shareShare', action('share')],
]

const CSS = `
html:has(> body > dialog.xrevamp-share[open]) { overflow: hidden !important; }
.xrevamp-share { box-sizing: border-box; width: min(1280px, 92vw); height: 88vh; max-width: none; max-height: none; margin: auto; padding: 0; border: 0;
  border-radius: 16px; overflow: hidden; background: var(--xrevamp-share-bg); color: var(--xrevamp-share-fg); }
.xrevamp-share::backdrop { background: rgb(0 0 0 / 0.55); }
.xrevamp-share[open] { display: grid; grid-template-columns: minmax(0, 1fr) 350px; }
.xrevamp-share-left { display: flex; overflow: auto; padding: 24px; background: color-mix(in srgb, currentColor 5%, transparent); }
.xrevamp-share-stage { flex: none; margin: auto; }
.xrevamp-share-scaler { transform-origin: 0 0; }
.xrevamp-share-shot { box-sizing: border-box; width: ${WIDTH + 48}px; padding: 24px; background: var(--xrevamp-share-bg); color: var(--xrevamp-share-fg); pointer-events: none; }
.xrevamp-share-card { overflow: hidden; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 16px; background: var(--xrevamp-share-bg); }
/* The ··· button, not the Repost button, which opens a menu too. */
.xrevamp-share-shot [data-slot="xds-menu-trigger"]:not(${ACTIONS} *), .xrevamp-share-shot button:has(${icon('icon-logo-grok')}) { visibility: hidden; }
${BUTTONS.map(([key, part]) => `.xrevamp-share-shot.no-${key} ${ACTIONS} ${part}`).join(',\n')} { display: none !important; }
.xrevamp-share-grid { display: grid; gap: 2px; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 16px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); margin-top: 12px; }
.xrevamp-share-grid[data-n="2"] { grid-template-columns: 1fr 1fr; }
.xrevamp-share-grid[data-n="3"] { grid-template: 1fr 1fr / 1fr 1fr; }
.xrevamp-share-grid[data-n="3"] > :first-child { grid-row: span 2; }
.xrevamp-share-grid[data-n="4"] { grid-template: 1fr 1fr / 1fr 1fr; }
.xrevamp-share-grid[data-n="many"] { grid-template-columns: repeat(3, 1fr); aspect-ratio: auto; }
.xrevamp-share-grid[data-n="many"] > * { aspect-ratio: 1; }
.xrevamp-share-all { display: flex; gap: 2px; margin-top: 12px; overflow: hidden; border-radius: 16px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.xrevamp-share-all.column { flex-direction: column; }
.xrevamp-share-all.column > * { flex: none !important; }
.xrevamp-share-tile { position: relative; min-width: 0; min-height: 0; }
.xrevamp-share-grid img, .xrevamp-share-all img, .xrevamp-share-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.xrevamp-share-cover { position: absolute; inset: 0; z-index: 1; background: #000; }
.xrevamp-share-shot.no-quote ${QUOTE}, .xrevamp-share-shot.no-quote ${POST} div:has(> ${POST}:only-child):not([data-article-part] *) { display: none !important; }
.xrevamp-share-badge { position: absolute; left: 12px; bottom: 12px; padding: 0 4px; border-radius: 4px; background: rgb(0 0 0 / 0.77); color: #fff; font: 700 13px/20px TwitterChirp, sans-serif; }
.xrevamp-share-side { display: flex; flex-direction: column; gap: 16px; overflow: auto; padding: 16px 20px; font: 15px/20px TwitterChirp, -apple-system, sans-serif; }
.xrevamp-share-side header { display: flex; align-items: center; justify-content: space-between; font-size: 20px; font-weight: 800; line-height: 24px; }
.xrevamp-share-side h3 { margin: 0 0 4px; font-size: 15px; font-weight: 700; }
.xrevamp-share-side label { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; cursor: pointer; }
.xrevamp-share-side label:has(:disabled) { opacity: 0.5; cursor: default; }
.xrevamp-share-side input { accent-color: var(--xrevamp-share-accent); }
.xrevamp-share-side input[type="range"] { flex: 1; }
.xrevamp-share-side input[type="number"] { width: 64px; font: inherit; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 4px; padding: 2px 4px; }
.xrevamp-share-side small { opacity: 0.7; }
.xrevamp-share-side footer { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
.xrevamp-share-side button { font: 700 15px/20px TwitterChirp, sans-serif; border-radius: 9999px; padding: 10px 16px; cursor: pointer; }
.xrevamp-share-side footer button { border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; }
.xrevamp-share-side footer button:first-child { border-color: transparent; background: var(--xrevamp-share-accent); color: #fff; }
.xrevamp-share-side header button { width: 36px; height: 36px; padding: 0; border: 0; display: grid; place-items: center; background: transparent; color: inherit; }
.xrevamp-share-side header button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
.xrevamp-share-side header svg { width: 20px; height: 20px; fill: currentColor; }
.xrevamp-share-side output { min-height: 20px; opacity: 0.8; }
.xrevamp-share-item:hover { background-color: light-dark(rgba(0, 0, 0, 0.03), rgba(255, 255, 255, 0.03)) !important; }
`

/** `/user/status/123` → `user-123.png` */
export function fileName(permalink: string) {
  const [, user, , id] = permalink.split('/')
  return `${user}-${id}.png`
}

/** The largest size X serves of a photo. */
export function largePhoto(url: string) {
  return url.includes('?') ? url : `${url}?name=large`
}

type Entity = Parameters<typeof entityMedia>[0] & {
  video_info?: { duration_millis?: number }
  original_info?: { width?: number; height?: number }
}
// Inside a post that `post` quotes or embeds, not `post` itself.
const quoted = (post: Element, node: Element) => node.closest(POST) !== post

// The part of the post that holds its own media: below it, beside it, its row of buttons.
// A quoted post can share that part, so stop below it.
function mediaBlock(post: Element) {
  const first = [...post.querySelectorAll(MEDIA_TILE)].find((media) => !quoted(post, media))
  let block: HTMLElement | null = null
  for (let node = first ?? null; node && node !== post; node = node.parentElement) {
    if (node.querySelector(POST)) return block
    block = node as HTMLElement
    const parent = node.parentElement
    if (parent && [...parent.children].some((child) => child !== node && child.querySelector(ACTIONS))) return block
  }
  return null
}

const svg = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
function image(src: string) {
  const img = document.createElement('img')
  img.crossOrigin = 'anonymous' // read again from the CDN for the export, which needs it readable
  img.src = src
  return img
}
// X's video cover: the picture, and the length or "GIF" at the bottom left.
function cover(src: string, badge: string, className: string) {
  const box = document.createElement('div')
  box.className = className
  box.append(image(src))
  if (badge) box.insertAdjacentHTML('beforeend', `<div class="xrevamp-share-badge">${badge}</div>`)
  return box
}
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
const hidesQuote = (values: ReturnType<Store['get']>) => (values.shareHideQuote ? values.shareHideQuote === 'on' : values.hideQuotes)
const badgeOf = (entity: Entity) =>
  entity.type === 'animated_gif' ? 'GIF' : entity.video_info?.duration_millis ? clock(entity.video_info.duration_millis) : ''

/** The frames of one video, read from X's CDN. */
function frames(url: string) {
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.preload = 'auto'
  video.src = url
  const ready = new Promise<void>((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true })
    video.addEventListener('error', () => reject(new Error('video')), { once: true })
  })
  let queue = Promise.resolve('')
  return {
    ready,
    duration: () => video.duration,
    at(seconds: number) {
      queue = queue.catch(() => '').then(async () => {
        await ready
        const target = Math.max(0, Math.min(seconds, video.duration - 0.05))
        if (Math.abs(video.currentTime - target) > 0.01) {
          const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
          video.currentTime = target
          await seeked
        }
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        canvas.getContext('2d')!.drawImage(video, 0, 0)
        return canvas.toDataURL('image/jpeg', 0.92)
      })
      return queue
    },
    dispose() {
      video.removeAttribute('src')
      video.load()
    },
  }
}

function open(store: Store, source: HTMLElement) {
  // A thread is one item of the timeline with several posts; share the posts of that item.
  const thread = [...(source.closest(TIMELINE_ITEM)?.querySelectorAll<HTMLElement>(`:scope > div > ${POST}`) ?? [])]
  if (!thread.includes(source)) thread.splice(0, thread.length, source)

  const id = postId(source)
  const relay = relaySource()
  const post = id && relay ? readPost(relay, id) : null
  const entities: Entity[] = post?.media ?? []
  const permalink = post ? `/${post.screenName}/status/${post.id}` : '/x/status/post'
  const several = entities.length > 1
  const videoEntity = entities.length === 1 && entities[0]!.type !== 'photo' ? entities[0]! : null
  const videoUrl = videoEntity ? entityMedia(videoEntity)?.url : undefined
  const film = videoEntity?.type === 'video' && videoUrl ? frames(videoUrl) : null
  let seconds = 0
  let still = videoEntity?.media_url_https ? largePhoto(videoEntity.media_url_https) : ''

  const body = getComputedStyle(document.body)
  const accent = document.querySelector(COMPOSE)
  const dialog = document.createElement('dialog')
  dialog.className = 'xrevamp-share'
  dialog.setAttribute('aria-label', t('shareAsImage'))
  dialog.style.setProperty('--xrevamp-share-bg', body.backgroundColor)
  dialog.style.setProperty('--xrevamp-share-fg', body.color)
  dialog.style.setProperty('--xrevamp-share-accent', accent ? getComputedStyle(accent).backgroundColor : 'rgb(29 155 240)')

  const left = document.createElement('div')
  left.className = 'xrevamp-share-left'
  const stage = document.createElement('div')
  stage.className = 'xrevamp-share-stage'
  const scaler = document.createElement('div')
  scaler.className = 'xrevamp-share-scaler'
  const shot = document.createElement('div')
  const card = document.createElement('div')
  card.className = 'xrevamp-share-card'
  shot.append(card)
  scaler.append(shot)
  stage.append(scaler)
  left.append(stage)

  // The preview shrinks to fit the window; the image keeps its full size.
  const fit = () => {
    const width = shot.offsetWidth
    const height = shot.offsetHeight
    const room = left.getBoundingClientRect()
    const scale = Math.max(0.25, Math.min(1, (room.width - 48) / width, (room.height - 48) / height))
    scaler.style.transform = `scale(${scale})`
    stage.style.width = `${width * scale}px`
    stage.style.height = `${height * scale}px`
  }
  new ResizeObserver(fit).observe(shot)

  const render = () => {
    const values = store.get()
    const grid = values.shareGrid ? values.shareGrid === 'on' : values.mediaGrid
    const hideReplies = values.shareHideReplies ? values.shareHideReplies === 'on' : values.hideThreadReplies
    shot.className = ['xrevamp-share-shot', ...BUTTONS.filter(([key]) => !values[key]).map(([key]) => `no-${key}`), hidesQuote(values) ? 'no-quote' : ''].join(' ')
    const posts = hideReplies ? thread.slice(0, 1) : thread
    // shortcut: X's line from the first post's avatar down to a hidden reply stays; find its mark if it bothers.
    const copies = posts.map((one) => (one === source ? sourceCopy(values, grid) : (one.cloneNode(true) as HTMLElement)))
    card.replaceChildren(...copies)
    fit()
  }
  const sourceCopy = (values: ReturnType<Store['get']>, grid: boolean) => {
    const copy = source.cloneNode(true) as HTMLElement
    // The post of a post page has no mark; the rules for quotes and media need one.
    // It also holds what is no part of the post: below its buttons, the user's own reply box.
    if (!copy.matches(POST)) {
      copy.setAttribute('role', 'article')
      copy.dataset.href = permalink
      copy.style.padding = '12px 16px'
      copy.querySelector('.xrevamp-show-more')?.remove()
      for (let node = postActions(copy); node && node !== copy; node = node.parentElement) while (node.nextSibling) node.nextSibling.remove()
    }
    const block = mediaBlock(copy)
    if (block && several && (values.shareAllImages || grid)) {
      // shortcut: with the grid off the copy keeps what X drew, a carousel or X's own grid; draw a carousel if that matters
      const all = values.shareAllImages
      const box = document.createElement('div')
      box.className = all ? `xrevamp-share-all${values.shareAllColumn ? ' column' : ''}` : 'xrevamp-share-grid'
      box.dataset.n = entities.length > 4 ? 'many' : String(entities.length)
      for (const entity of entities) {
        const src = entity.media_url_https ? largePhoto(entity.media_url_https) : ''
        const tile = entity.type === 'photo' ? Object.assign(document.createElement('div'), { className: 'xrevamp-share-tile' }) : cover(src, badgeOf(entity), 'xrevamp-share-tile')
        if (entity.type === 'photo') tile.append(image(src))
        if (all) {
          // In a row at a shared height each item grows by its width-to-height ratio; a column ignores the growth.
          const { width, height } = entity.original_info ?? {}
          const ratio = width && height ? width / height : 16 / 9
          tile.style.aspectRatio = String(ratio)
          tile.style.flex = `${ratio} 1 0`
        }
        box.append(tile)
      }
      block.replaceWith(box)
    }
    // X's player shows the page's video, which a copy cannot play: the chosen frame covers it.
    const player = [...copy.querySelectorAll<HTMLElement>(VIDEO_BOX)].find((node) => !quoted(copy, node))
    if (player && videoEntity && still) {
      if (getComputedStyle(source.querySelector(VIDEO_BOX)!).position === 'static') player.style.position = 'relative'
      player.append(cover(still, badgeOf(videoEntity), 'xrevamp-share-cover'))
    }
    return copy
  }

  // The options.
  const side = document.createElement('div')
  side.className = 'xrevamp-share-side'
  const header = document.createElement('header')
  header.textContent = t('shareAsImage')
  const close = document.createElement('button')
  close.innerHTML = svg(CLOSE)
  close.setAttribute('aria-label', t('close'))
  close.onclick = () => dialog.close()
  header.append(close)
  side.append(header)
  const section = (title: MessageKey) => {
    const box = document.createElement('section')
    box.append(Object.assign(document.createElement('h3'), { textContent: t(title) }))
    side.append(box)
    return box
  }
  const check = (parent: HTMLElement, label: MessageKey, checked: () => boolean, change: (on: boolean) => void, disabled = () => false) => {
    const row = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    const sync = () => { input.checked = checked(); input.disabled = disabled() }
    input.onchange = () => { change(input.checked); refresh(); render() }
    row.append(t(label), input)
    parent.append(row)
    syncs.push(sync)
  }
  const syncs: (() => void)[] = []
  const refresh = () => syncs.forEach((sync) => sync())

  const actions = section('shareActions')
  // shareViews is left out while X shows no views on its cards (docs/todo.md).
  for (const [key] of BUTTONS) if (key !== 'shareViews') check(actions, key, () => store.get()[key], (on) => store.set(key, on))
  if (several) {
    const media = section('shareMedia')
    const values = () => store.get()
    check(media, 'shareGrid', () => (values().shareGrid ? values().shareGrid === 'on' : values().mediaGrid), (on) => store.set('shareGrid', on ? 'on' : 'off'), () => values().shareAllImages)
    check(media, 'shareAllImages', () => values().shareAllImages, (on) => store.set('shareAllImages', on))
    check(media, 'shareAllColumn', () => values().shareAllColumn, (on) => store.set('shareAllColumn', on), () => !values().shareAllImages)
  }
  const quoting = thread.some((one) => one.querySelector(QUOTE))
  if (thread.length > 1 || quoting) {
    const box = section('shareContent')
    const values = () => store.get()
    if (quoting) check(box, 'shareHideQuote', () => hidesQuote(values()), (on) => store.set('shareHideQuote', on ? 'on' : 'off'))
    if (thread.length > 1) check(box, 'shareHideReplies', () => (values().shareHideReplies ? values().shareHideReplies === 'on' : values().hideThreadReplies), (on) => store.set('shareHideReplies', on ? 'on' : 'off'))
  }
  if (videoEntity?.type === 'video') {
    const box = section('shareVideo')
    const row = document.createElement('label')
    const range = Object.assign(document.createElement('input'), { type: 'range', min: '0', step: '0.1', value: '0', disabled: true })
    const number = Object.assign(document.createElement('input'), { type: 'number', min: '0', step: '0.1', value: '0', disabled: true })
    row.append(range, number)
    box.append(row)
    const note = document.createElement('small')
    box.append(note)
    const seek = (value: number) => {
      if (!film || !Number.isFinite(value)) return
      seconds = Math.max(0, Math.min(value, film.duration()))
      range.value = number.value = String(Math.round(seconds * 10) / 10)
      const wanted = seconds
      void film.at(seconds).then((frame) => { if (frame && wanted === seconds) { still = frame; render() } })
    }
    range.oninput = () => seek(range.valueAsNumber)
    number.oninput = () => seek(number.valueAsNumber)
    if (film) {
      film.ready.then(() => {
        range.max = number.max = String(Math.floor(film.duration() * 10) / 10)
        range.disabled = number.disabled = false
        seek(0)
      }, () => (note.textContent = t('shareNoVideo')))
    } else note.textContent = t('shareNoVideo')
  }

  // Copy and download.
  const footer = document.createElement('footer')
  const status = document.createElement('output')
  const make = () =>
    domToBlob(shot, {
      width: shot.offsetWidth,
      height: shot.offsetHeight,
      // A canvas is at most 32767px high in Chromium: a long article gets a lower resolution.
      scale: Math.min(2, 32000 / shot.offsetHeight),
      backgroundColor: body.backgroundColor,
      // Read X's media again with CORS: the page's own copies were loaded without it (ADR-0001).
      fetch: { requestInit: { cache: 'reload' } },
    })
  const fail = (error: unknown) => {
    console.warn('[X-Revamp] share as image', error)
    status.textContent = t('shareFailed')
  }
  const copyButton = Object.assign(document.createElement('button'), { textContent: t('copyImage') })
  copyButton.onclick = () => {
    status.textContent = ''
    navigator.clipboard.write([new ClipboardItem({ 'image/png': make() })]).then(() => (status.textContent = t('copied')), fail)
  }
  const downloadButton = Object.assign(document.createElement('button'), { textContent: t('downloadImage') })
  downloadButton.onclick = () => {
    status.textContent = ''
    make().then((blob) => {
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: fileName(permalink) })
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    }, fail)
  }
  footer.append(copyButton, downloadButton, status)
  side.append(footer)

  dialog.append(left, side)
  // Escape closes this window only, not the post popup below it.
  dialog.addEventListener('keydown', (event) => event.key === 'Escape' && event.stopPropagation())
  dialog.addEventListener('click', (event) => event.target === dialog && dialog.close())
  dialog.addEventListener('close', () => { film?.dispose(); dialog.remove() })
  document.body.append(dialog)
  refresh()
  render()
  dialog.showModal()
  fit()
}

/** "Share as image" in the ··· menu of a post. */
export function installShareImage(store: Store) {
  addStyle(CSS)
  onPageChange(() => {
    if (!store.get().enabled || !store.get().shareImage) return
    const menu = document.querySelector(MENU)
    const caret = menu && (menuTrigger(menu) as HTMLElement | null)
    const post = caret && menuPost(caret)
    if (!menu || !caret || !post) return
    const items = [...menu.querySelectorAll(`${MENU_ITEM}:not(.xrevamp-share-item):not(.xrevamp-dl-item)`)]
    const last = items.at(-1)
    // X can fill the menu after the first render; keep ours at the end.
    const existing = menu.querySelector('.xrevamp-share-item')
    if (existing) return void (last && last.nextElementSibling !== existing && last.after(existing))
    const model = items.find((item) => item.querySelector('svg'))
    if (!model || !last) return
    last.after(cloneMenuItem(model, 'xrevamp-share-item', t('shareAsImage'), PICTURE, () => {
      caret.click() // X's own way to close its menu
      open(store, post)
    }))
  })
}
