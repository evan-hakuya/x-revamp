import { t } from './i18n.ts'
import { entityMedia } from './media-preview.ts'
import { addStyle, onPageChange } from './page.ts'
import { MEDIA_TILE, MENU, MENU_ITEM, menuTrigger, POST, postId, readPost, relaySource } from './x.ts'
import type { Store } from './settings.ts'

declare const GM_xmlhttpRequest: ((details: {
  method: 'GET'
  url: string
  responseType: 'arraybuffer'
  onload: (res: { status: number; response: ArrayBuffer; responseHeaders?: string }) => void
  onerror: () => void
}) => void) | undefined

declare const GM_download: ((details: {
  url: string
  name: string
}) => void) | undefined

export type DownloadItem = {
  kind: 'photo' | 'video'
  url: string
}

export type DownloadContext = {
  authorID: string
  tweetID: string
  date?: Date
}

type Entity = Parameters<typeof entityMedia>[0]

const DOWNLOAD_ICON = 'M12 16l-5-5 1.41-1.41L11 12.17V4h2v8.17l2.59-2.58L17 11l-5 5zm-7 2h14v2H5v-2z'
const ROTATE_ICON = 'M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z'
const ZOOM_IN_ICON = 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z'
const ZOOM_OUT_ICON = 'M5 11h14v2H5z'
const DOWNLOAD_ALL_ICON = 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5zm14-3h2v6H3v-6h2v4h14v-4z'

const TOOLBOX_CSS = `
/* A row at the top centre of the media, between X's close and side buttons, in their look. */
.xrevamp-toolbox { position:absolute; z-index:20; top:12px; left:50%; translate:-50% 0; display:flex; align-items:center; gap:12px; pointer-events:none; transition:opacity 0.2s ease; }
/* Out of the way while the pointer rests; the next move brings it back. */
.xrevamp-toolbox.xrevamp-idle:not(:focus-within) { opacity:0; }
.xrevamp-toolbox.xrevamp-idle:not(:focus-within) > div { pointer-events:none; }
.xrevamp-toolbox > div { display:flex; gap:4px; pointer-events:auto; }
.xrevamp-toolbox [hidden] { display:none !important; }
.xrevamp-toolbox button { position:static !important; transform:none !important; display:grid; place-items:center; min-width:36px; height:36px; padding:0; border:0; border-radius:9999px; background:rgb(0 0 0 / 75%); color:#fff; font:700 13px/1 TwitterChirp, -apple-system, system-ui, sans-serif; cursor:pointer; }
.xrevamp-toolbox .xrevamp-zoom-level { min-width:56px; padding:0 8px; }
.xrevamp-toolbox .xrevamp-rotate-left svg { scale:-1 1; }
.xrevamp-toolbox button:hover { background:rgb(48 48 48 / 90%); }
.xrevamp-toolbox button[disabled] { opacity:0.5; cursor:wait; }
.xrevamp-toolbox svg { display:block; width:20px; height:20px; fill:currentColor; }
.xrevamp-zoomed { cursor:grab; }
.xrevamp-zoomed:active { cursor:grabbing; }
:is(.xrevamp-dl-item, .xrevamp-dl-ctx):hover { background-color:light-dark(rgba(0, 0, 0, 0.03), rgba(255, 255, 255, 0.03)) !important; }
`

let styled = false
function ensureStyle() {
  if (styled) return
  styled = true
  addStyle(TOOLBOX_CSS)
}

const CRC_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[i] = c >>> 0
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Builds a standard STORE (uncompressed) ZIP archive in memory. */
export function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const nameBytes = encoder.encode(file.name)
    const crc = crc32(file.data)
    const size = file.data.length

    const local = new Uint8Array(30 + nameBytes.length + size)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 filename
    lv.setUint16(8, 0, true) // STORE
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(file.data, 30 + nameBytes.length)
    locals.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centrals.push(central)

    offset += local.length
  }

  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + centralSize + eocd.length)
  let pos = 0
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

/** Converts a Twitter/X media URL to its original-quality photo URL when applicable. */
export function origPhotoUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (!parsed.hostname.endsWith('twimg.com')) return url
    if (parsed.searchParams.has('name')) {
      parsed.searchParams.set('name', 'orig')
      return parsed.toString()
    }
    const extMatch = parsed.pathname.match(/\.([a-z0-9]+)$/i)
    if (extMatch && parsed.pathname.includes('/media/')) {
      parsed.pathname = parsed.pathname.slice(0, -extMatch[0].length)
      parsed.searchParams.set('format', extMatch[1].toLowerCase())
      parsed.searchParams.set('name', 'orig')
      return parsed.toString()
    }
    return url
  } catch {
    return url
  }
}

/** Guesses a file extension from a media URL or Content-Type header. */
export function guessExt(url: string, kind: 'photo' | 'video', contentType?: string): string {
  const ct = contentType?.toLowerCase() ?? ''
  if (ct.includes('video/mp4')) return 'mp4'
  if (ct.includes('image/png')) return 'png'
  if (ct.includes('image/webp')) return 'webp'
  if (ct.includes('image/gif')) return 'gif'
  if (ct.includes('image/jpeg')) return 'jpg'
  try {
    const parsed = new URL(url)
    const fmt = parsed.searchParams.get('format')
    if (fmt && /^[a-z0-9]+$/i.test(fmt)) return fmt.toLowerCase()
    const match = parsed.pathname.match(/\.([a-z0-9]+)$/i)
    if (match) return match[1].toLowerCase()
  } catch { /* ignore */ }
  return kind === 'video' ? 'mp4' : 'jpg'
}

/** Formats a filename from a user template such as `{{authorID}}-{{tweetID}}-{{index}}`. */
export function formatDownloadName(
  template: string,
  ctx: DownloadContext,
  index?: number,
  ext = 'jpg',
): string {
  const now = ctx.date ?? new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const vars: Record<string, string> = {
    authorID: ctx.authorID || 'x',
    tweetID: ctx.tweetID || 'post',
    index: index === undefined ? '' : String(index),
    yyyy: String(now.getFullYear()),
    mm: pad(now.getMonth() + 1),
    dd: pad(now.getDate()),
    hh: pad(now.getHours()),
    min: pad(now.getMinutes()),
    ss: pad(now.getSeconds()),
  }
  const raw = (template || '{{authorID}}-{{tweetID}}-{{index}}').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) =>
    key in vars ? vars[key] : '',
  )
  const clean = raw
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/-{2,}/g, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
  return `${clean || `${vars.authorID}-${vars.tweetID}`}.${ext}`
}

export function contextFromPermalink(permalink?: string, createdAt?: string): DownloadContext {
  const [, authorID = 'x', tweetID = 'post'] = permalink?.match(/^\/([^/]+)\/status\/(\d+)/) ?? []
  const parsed = createdAt ? new Date(createdAt) : undefined
  const date = parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined
  return { authorID, tweetID, date }
}

/** The media of a post, from X's Relay store. */
export function mediaOfPost(restId: string): { items: DownloadItem[]; ctx: DownloadContext } | undefined {
  const source = relaySource()
  const post = source && readPost(source, restId)
  const items = (post?.media ?? [])
    .map(entityMedia)
    .filter((m): m is NonNullable<typeof m> => !!m)
    .map((m) => ({ kind: m.kind, url: m.kind === 'photo' ? origPhotoUrl(m.url) : m.url }))
  if (post && items.length) return { items, ctx: { authorID: post.screenName, tweetID: post.id, date: post.createdAt } }
}

export function mediaFromNode(node: Element): { items: DownloadItem[]; ctx: DownloadContext } | undefined {
  const id = postId(node)
  const found = id ? mediaOfPost(id) : undefined
  if (found) return found
  // Without the store, the photos on the page.
  const href = node.closest(POST)?.getAttribute('data-href') ?? undefined
  const imgs = [...node.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')]
  const items: DownloadItem[] = []
  for (const img of imgs) {
    const url = origPhotoUrl(img.currentSrc || img.src)
    if (url.startsWith('https://')) items.push({ kind: 'photo', url })
  }
  if (items.length) return { items, ctx: contextFromPermalink(href) }
}

function fetchBytes(url: string): Promise<{ bytes: Uint8Array; contentType?: string }> {
  if (typeof GM_xmlhttpRequest === 'function') {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'arraybuffer',
        onload: (res) => {
          if (res.status >= 200 && res.status < 300 && res.response) {
            const ct = res.responseHeaders?.match(/^content-type:\s*([^\r\n;]+)/im)?.[1]
            resolve({ bytes: new Uint8Array(res.response), contentType: ct })
          } else {
            reject(new Error(`HTTP ${res.status}`))
          }
        },
        onerror: () => reject(new Error('network error')),
      })
    })
  }
  return fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? undefined }
  })
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: filename })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadSingle(store: Store, item: DownloadItem, ctx: DownloadContext, index?: number) {
  const url = item.kind === 'photo' ? origPhotoUrl(item.url) : item.url
  if (store.get().downloadExternal && typeof GM_download === 'function') {
    // No blob fallback: a cancelled or rejected GM_download would otherwise start a second download.
    GM_download({ url, name: formatDownloadName(store.get().downloadNameTemplate, ctx, index, guessExt(url, item.kind)) })
    return
  }
  const { bytes, contentType } = await fetchBytes(url)
  const ext = guessExt(url, item.kind, contentType)
  const name = formatDownloadName(store.get().downloadNameTemplate, ctx, index, ext)
  triggerDownload(new Blob([bytes.buffer as ArrayBuffer], { type: contentType || 'application/octet-stream' }), name)
}

export async function downloadAll(store: Store, items: DownloadItem[], ctx: DownloadContext) {
  if (!items.length) return
  if (items.length === 1) return downloadSingle(store, items[0], ctx, 1)
  const template = store.get().downloadNameTemplate
  const entries: { name: string; data: Uint8Array }[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const url = item.kind === 'photo' ? origPhotoUrl(item.url) : item.url
    const { bytes, contentType } = await fetchBytes(url)
    const ext = guessExt(url, item.kind, contentType)
    entries.push({ name: formatDownloadName(template, ctx, i + 1, ext), data: bytes })
  }
  const zipBytes = buildZip(entries)
  const zipName = formatDownloadName(template, ctx, undefined, 'zip')
  triggerDownload(new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }), zipName)
}

function iconButton(label: string, path: string, onClick: (btn: HTMLButtonElement) => void | Promise<void>) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.title = label
  btn.setAttribute('aria-label', label)
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
  btn.addEventListener('click', async (e) => {
    e.stopPropagation()
    btn.disabled = true
    try { await onClick(btn) } finally { btn.disabled = false }
  })
  return btn
}

export type ToolboxOptions = {
  getTarget: () => HTMLElement | null
  getCurrent: () => { item: DownloadItem; index: number } | undefined
  getAll: () => DownloadItem[]
  getContext: () => DownloadContext
  store: Store
  /** Where the wheel zooms and a drag pans: the area around the media. */
  surface: HTMLElement
}

export type View = { x: number; y: number; scale: number }
export const MIN_SCALE = 0.5
export const MAX_SCALE = 8

/** The view after scaling by `factor` with the point `at` (from the media's untransformed centre) kept in place. */
export function zoomAt(view: View, factor: number, at: { x: number; y: number }): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor))
  if (scale === 1) return { x: 0, y: 0, scale } // back at the fit size the media sits centred again
  const k = scale / view.scale
  return { x: at.x - k * (at.x - view.x), y: at.y - k * (at.y - view.y), scale }
}

/**
 * What a wheel gesture does, decided once by its first event: a trackpad swipe drifts between
 * the axes and its momentum tails off upwards, so event by event it would zoom halfway through.
 * A pinch (ctrlKey) always zooms. Events less than `GESTURE_GAP` ms apart are one gesture.
 */
export type WheelAxis = 'pan' | 'zoom'
export const GESTURE_GAP = 200
export function wheelAxis(last: { axis: WheelAxis; at: number } | undefined, event: { deltaX: number; deltaY: number; ctrlKey: boolean }, now: number): WheelAxis {
  if (event.ctrlKey) return 'zoom'
  if (last && now - last.at < GESTURE_GAP) return last.axis
  return Math.abs(event.deltaX) > Math.abs(event.deltaY) ? 'pan' : 'zoom'
}

// The toolboxes on the page; the keys act on the one in sight.
const toolboxes = new Set<{ element: HTMLElement; key: (event: KeyboardEvent) => void }>()
let listening = false
const listenForKeys = () =>
  addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null
    if (event.metaKey || event.ctrlKey || event.altKey || target?.closest('input, textarea, [contenteditable="true"]')) return
    for (const box of toolboxes) {
      if (!box.element.isConnected) toolboxes.delete(box)
      else if (box.element.offsetParent) return box.key(event)
    }
  }, true)

/** A row of tools over a media viewer: rotate both ways, zoom with its level, download one or all. */
export function createMediaToolbox(opts: ToolboxOptions) {
  ensureStyle()
  if (!listening) {
    listening = true
    listenForKeys()
  }
  let target: HTMLElement | null = null
  let rotation = 0
  let view: View = { x: 0, y: 0, scale: 1 }

  const root = document.createElement('div')
  root.className = 'xrevamp-toolbox'
  const group = (...buttons: HTMLElement[]) => {
    const box = document.createElement('div')
    box.append(...buttons)
    return box
  }
  const level = iconButton(t('fitWindow'), '', () => set({ x: 0, y: 0, scale: 1 }))
  level.className = 'xrevamp-zoom-level'
  const left = iconButton(t('rotateLeft'), ROTATE_ICON, () => rotate(-90))
  left.className = 'xrevamp-rotate-left'
  const zoom = group(
    iconButton(t('zoomOut'), ZOOM_OUT_ICON, () => zoomBy(1 / 1.25)),
    level,
    iconButton(t('zoomIn'), ZOOM_IN_ICON, () => zoomBy(1.25)),
  )
  const all = iconButton(t('downloadAllMedia'), DOWNLOAD_ALL_ICON, () => downloadAll(opts.store, opts.getAll(), opts.getContext()))
  root.append(
    group(left, iconButton(t('rotateRight'), ROTATE_ICON, () => rotate(90))),
    zoom,
    group(
      iconButton(t('downloadMedia'), DOWNLOAD_ICON, async () => {
        const cur = opts.getCurrent()
        if (cur) await downloadSingle(opts.store, cur.item, opts.getContext(), cur.index + 1)
      }),
      all,
    ),
  )

  const apply = () => {
    if (!target) return
    const zoomed = view.scale !== 1 || view.x !== 0 || view.y !== 0
    target.style.transform = zoomed || rotation ? `translate(${view.x}px, ${view.y}px) rotate(${rotation}deg) scale(${view.scale})` : ''
    target.classList.toggle('xrevamp-zoomed', view.scale > 1)
    level.textContent = `${Math.round(view.scale * 100)}%`
  }
  /** Follows the media on show; a new one starts unrotated at the fit size. */
  const sync = () => {
    const next = opts.getTarget()
    if (next !== target) {
      if (target) {
        target.style.transform = ''
        target.classList.remove('xrevamp-zoomed')
      }
      target = next
      rotation = 0
      view = { x: 0, y: 0, scale: 1 }
      if (target) target.style.transition = 'transform 0.15s ease'
    }
    zoom.hidden = target instanceof HTMLVideoElement // a video's own controls take the clicks and drags
    all.hidden = opts.getAll().length < 2
    apply()
  }
  const set = (next: View) => {
    sync()
    view = next
    apply()
  }
  const rotate = (degrees: number) => {
    sync()
    rotation += degrees
    apply()
  }
  // From the centre of the media as laid out, before X-Revamp moved it.
  const fromCentre = (clientX: number, clientY: number) => {
    const rect = target!.getBoundingClientRect()
    return { x: clientX - (rect.left + rect.width / 2 - view.x), y: clientY - (rect.top + rect.height / 2 - view.y) }
  }
  const zoomBy = (factor: number, at?: { x: number; y: number }) => {
    sync()
    if (!target || zoom.hidden) return
    view = zoomAt(view, factor, at ?? { x: 0, y: 0 })
    apply()
  }

  const surface = opts.surface
  // Shown while the pointer moves and for 2 seconds after; kept while the pointer is on it.
  let idle = 0
  let over = false
  const wake = () => {
    root.classList.remove('xrevamp-idle')
    clearTimeout(idle)
    idle = window.setTimeout(() => !over && !drag && root.classList.add('xrevamp-idle'), 2000)
  }
  root.addEventListener('pointerenter', () => ((over = true), wake()))
  root.addEventListener('pointerleave', () => ((over = false), wake()))
  // Hidden, it waits for a deliberate move: 250 ms of moving with no pause over 100 ms. A nudge
  // or a hand resting on the mouse leaves it hidden; once shown, any move keeps it.
  let moveStart = 0
  let lastMove = 0
  surface.addEventListener('pointermove', (event) => {
    const now = event.timeStamp
    if (now - lastMove > 100) moveStart = now
    lastMove = now
    if (!root.classList.contains('xrevamp-idle') || now - moveStart >= 250) wake()
  })
  surface.addEventListener('pointerleave', (event) => {
    if (root.contains(event.relatedTarget as Node)) return
    clearTimeout(idle)
    root.classList.add('xrevamp-idle')
  })
  wake() // shown at first, so it is found
  let gesture: { axis: WheelAxis; at: number } | undefined
  surface.addEventListener('wheel', (event) => {
    sync()
    if (!target || zoom.hidden || !root.offsetParent) return
    gesture = { axis: wheelAxis(gesture, event, event.timeStamp), at: event.timeStamp }
    const sideways = gesture.axis === 'pan'
    if (sideways && view.scale <= 1) return // a sideways swipe at the fit size goes to the next media
    event.preventDefault()
    if (sideways) {
      view = { ...view, x: view.x - event.deltaX, y: view.y - event.deltaY }
      target.style.transition = 'none'
      apply()
      return
    }
    target.style.transition = 'none'
    wake() // shows the new zoom level
    zoomBy(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), fromCentre(event.clientX, event.clientY))
    requestAnimationFrame(() => target && (target.style.transition = 'transform 0.15s ease'))
  }, { passive: false })

  // When zoomed in, a drag on the media moves it instead of swiping to the next one.
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined
  surface.addEventListener('pointerdown', (event) => {
    sync()
    if (event.button !== 0 || !target || view.scale <= 1 || !target.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    surface.setPointerCapture(event.pointerId)
    target.style.transition = 'none'
  }, true)
  surface.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return
    event.stopPropagation()
    view = { ...view, x: view.x + event.clientX - drag.x, y: view.y + event.clientY - drag.y }
    drag = { ...drag, x: event.clientX, y: event.clientY, moved: true }
    apply()
  }, true)
  const endDrag = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return
    const moved = drag.moved
    drag = undefined
    if (target) target.style.transition = 'transform 0.15s ease'
    // A drag is not a click on the media.
    if (moved) surface.addEventListener('click', (click) => (click.stopPropagation(), click.preventDefault()), { capture: true, once: true })
  }
  surface.addEventListener('pointerup', endDrag, true)
  surface.addEventListener('pointercancel', endDrag, true)
  surface.addEventListener('dragstart', (event) => view.scale > 1 && event.preventDefault())
  // A double click switches between the fit size and the image's own pixels.
  surface.addEventListener('dblclick', (event) => {
    sync()
    const image = target instanceof HTMLImageElement ? target : target?.querySelector('img')
    if (!target || !image || !target.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    if (view.scale !== 1) return set({ x: 0, y: 0, scale: 1 })
    const actual = image.naturalWidth / target.getBoundingClientRect().width
    zoomBy(actual > 1.05 ? actual : 2, fromCentre(event.clientX, event.clientY))
  }, true)

  toolboxes.add({
    element: root,
    key: (event) => {
      if (event.key === '+' || event.key === '=') zoomBy(1.25)
      else if (event.key === '-') zoomBy(1 / 1.25)
      else if (event.key === '0') set({ x: 0, y: 0, scale: 1 })
      else return
      wake() // shows the new zoom level
      event.preventDefault()
      event.stopPropagation()
    },
  })
  /** Puts the media back as X showed it, then follows the one on show. */
  const reset = () => {
    if (target) {
      target.style.transform = ''
      target.classList.remove('xrevamp-zoomed')
    }
    target = null
    sync()
  }
  return { element: root, sync, reset }
}

/** A new item for X's menu, made from one of its own: its icon and label replaced. */
export function cloneMenuItem(model: Element, cls: string, label: string, icon: string, onClick: () => void) {
  const item = model.cloneNode(true) as HTMLElement
  item.classList.add(cls)
  item.removeAttribute('id')
  const svg = item.querySelector('svg')
  if (svg) {
    svg.innerHTML = `<path d="${icon}"/>`
    svg.removeAttribute('data-icon')
  }
  // The icon is in a box of its own; the label is the other child.
  const text = [...item.children].find((child) => !child.querySelector('svg'))
  if (text) text.textContent = label
  item.addEventListener('click', (event) => {
    event.stopPropagation()
    onClick()
  })
  return item
}

/** Adds media download actions to post ··· menus and native image context menus. */
export function installMediaDownload(store: Store) {
  ensureStyle()
  let lastRightClickedMedia: { items: DownloadItem[]; index: number; ctx: DownloadContext } | null = null

  addEventListener('contextmenu', (e) => {
    if (!store.get().enabled || !(e.target instanceof Element)) return
    const hit = e.target.closest(MEDIA_TILE)
    if (!hit) { lastRightClickedMedia = null; return }
    const data = mediaFromNode(hit)
    if (!data) { lastRightClickedMedia = null; return }
    const link = hit.getAttribute('href')
    const num = link?.match(/\/(?:photo|video)\/(\d+)(?:[?#]|$)/)?.[1]
    const index = num ? Math.max(0, Math.min(data.items.length - 1, Number(num) - 1)) : 0
    lastRightClickedMedia = { items: data.items, index, ctx: data.ctx }
  }, true)

  onPageChange(() => {
    if (!store.get().enabled) return
    const menu = document.querySelector(MENU)
    if (!menu) return

    // 1. Post ··· menu (both timeline cards and detail overlay)
    const caret = menuTrigger(menu) as HTMLElement | null
    if (caret) {
      const data = mediaFromNode(caret)
      if (!data?.items.length) return
      const items = [...menu.querySelectorAll(`${MENU_ITEM}:not(.xrevamp-dl-item):not(.xrevamp-share-item)`)]
      const last = menu.querySelector('.xrevamp-share-item') ?? items.at(-1)
      const existing = menu.querySelector('.xrevamp-dl-item')
      if (existing) return void (last && last.nextElementSibling !== existing && last.after(existing))
      const model = items.find((item) => item.querySelector('svg') && item.querySelector('span'))
      if (!model || !last) return
      const label = data.items.length > 1 ? t('downloadAllMedia') : t('downloadMedia')
      const icon = data.items.length > 1 ? DOWNLOAD_ALL_ICON : DOWNLOAD_ICON
      const entry = cloneMenuItem(model, 'xrevamp-dl-item', label, icon, () => {
        caret.click()
        void downloadAll(store, data.items, data.ctx)
      })
      last.after(entry)
      return
    }

    // 2. X's native right-click menu on a photo ("Copy photo address")
    if (lastRightClickedMedia) {
      const snapshot = lastRightClickedMedia
      const items = [...menu.querySelectorAll('[role="menuitem"]:not(.xrevamp-dl-ctx)')]
      const last = items.at(-1)
      if (!last) return
      const existing = [...menu.querySelectorAll('.xrevamp-dl-ctx')]
      if (existing.length) {
        let anchor: Element = last
        for (const node of existing) {
          if (anchor.nextElementSibling !== node) anchor.after(node)
          anchor = node
        }
        return
      }
      const model = items.find((item) => item.tagName === 'DIV' && item.querySelector('span'))
      if (!model) return
      const closeMenu = () => {
        lastRightClickedMedia = null
        document.body.click()
      }
      const one = cloneMenuItem(model, 'xrevamp-dl-ctx', t('downloadMedia'), DOWNLOAD_ICON, () => {
        closeMenu()
        void downloadSingle(store, snapshot.items[snapshot.index], snapshot.ctx, snapshot.index + 1)
      })
      last.after(one)
      if (snapshot.items.length > 1) {
        const all = cloneMenuItem(model, 'xrevamp-dl-ctx', t('downloadAllMedia'), DOWNLOAD_ALL_ICON, () => {
          closeMenu()
          void downloadAll(store, snapshot.items, snapshot.ctx)
        })
        one.after(all)
      }
    }
  })
}
