import { t } from './i18n.ts'
import { createMediaToolbox, mediaOfPost } from './media-download.ts'
import { addStyle, onPageChange, queuePageCheck } from './page.ts'
import { feedKind, isArticlePage, isMediaLayer, pagePath } from './route.ts'
import type { Store } from './settings.ts'
import { createToc } from './toc.ts'
import { articleOf, DOCK, postActions, FOCAL, findRouter, findVirtualizer, MEDIA_VIEWER, openViewer, VIEWER_MEDIA, viewerPane, PAGE, PAGE_HEADER, POST, postText, relaySource, resolve, tweetRecordId } from './x.ts'

// The detail overlay is one popup size for every post: media or cover on the left, the post and
// its replies in a side column on the right.
const POP = { width: 1280, vw: 92, vh: 88, side: 350, radius: 16 }
const TOP = `${(100 - POP.vh) / 2}vh`
const WIDTH = `min(${POP.width}px, ${POP.vw}vw)`

// X's media viewer is a full-window modal with this layout; X-Revamp makes it the popup.
// :has() cannot hold another :has(). Known from its first frame by the black surface and its dark
// part: the media and the post's buttons come only once the post has loaded, till then it was full-window.
const VIEWPORT = '[data-slot="xds-modal-viewport"]:has(> * > * > [role="dialog"][class*="bg-black"] [data-theme="dark"])'
// The line with a post's date and views, under its text.
const DATE_LINE = 'html.xrevamp-overlay div:has(> a > time):has(> a[href$="/analytics"])'
const CSS = `
html.xrevamp-overlay ${VIEWPORT} { pointer-events: auto !important; justify-content: center !important; align-items: center !important; background: rgb(0 0 0 / 0.55); }
html.xrevamp-overlay ${VIEWPORT} > * > * > [role="dialog"], dialog.xrevamp-media-preview {
  flex: none !important;
  width: ${WIDTH} !important;
  height: ${POP.vh}vh !important;
  border-radius: ${POP.radius}px !important;
  overflow: hidden;
  background: #000 !important;
}
dialog.xrevamp-media-preview::backdrop { background: rgb(0 0 0 / 0.55); }
/* In the 350px side column an edited post's date and views do not fit X's one line, and each part
   broke in two: smaller they fit, and a longer language moves the views to the next line. */
@container post (width < 340px) {
  ${DATE_LINE} { flex-wrap: wrap; }
  ${DATE_LINE} > a { white-space: nowrap; font-size: 13px; }
}

/* A post without media has no viewer, so X shows its real post page and X-Revamp lays that out as
   the same popup (the "sheet"). A still copy of the feed lies above the page, with a hole of the
   popup's size. Through the hole show the cover (the text, on the left) and the post page (on
   the right), which scrolls with the window because X's reply list needs that. */
#xrevamp-backdrop { position: fixed; inset: 0; z-index: 30; overflow: hidden; background: var(--xrevamp-bg); }
#xrevamp-backdrop * { pointer-events: none !important; }
html.xrevamp-sheet #xrevamp-backdrop::after { content: ''; position: absolute; inset: 0; z-index: 99; background: rgb(0 0 0 / 0.55); }
/* X's floating buttons sit above the backdrop: darkened as the dimming would (55% black is 45%
   brightness), and a click on them falls through to the backdrop and closes the popup. */
html.xrevamp-sheet ${DOCK} { filter: brightness(0.45); pointer-events: none !important; }
html.xrevamp-sheet ${DOCK} * { pointer-events: none !important; }
#xrevamp-cover {
  position: fixed;
  z-index: 31;
  left: calc(50vw - ${WIDTH} / 2);
  top: ${TOP};
  width: calc(${WIDTH} - ${POP.side}px);
  height: ${POP.vh}vh;
  display: flex;
  flex-direction: column;
  border-radius: ${POP.radius}px 0 0 ${POP.radius}px;
  background: color-mix(in srgb, var(--xrevamp-bg) 90%, gray);
  color: var(--xrevamp-fg);
}
/* Like X's viewer: "close" at the top left, "hide the side column" at the top right. */
.xrevamp-cover-tools { position: absolute; inset: 12px 12px auto; display: flex; justify-content: space-between; pointer-events: none; }
.xrevamp-cover-tools button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 9999px; background: none; color: inherit; cursor: pointer; pointer-events: auto; }
.xrevamp-cover-tools button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
.xrevamp-cover-tools svg { width: 20px; height: 20px; fill: currentColor; }
html.xrevamp-sheet-wide #xrevamp-cover { width: ${WIDTH}; border-radius: ${POP.radius}px; }
/* The cover has the text above and, like X's viewer, the post's buttons below. */
.xrevamp-cover-text { flex: 1; min-height: 0; display: flex; padding: 48px; overflow: auto; }
.xrevamp-cover-text > * { display: block !important; margin: auto; font-size: var(--xrevamp-cover-font) !important; line-height: 1.5 !important; -webkit-line-clamp: unset !important; }
/* A long-form article is read on the cover in X's own type, from the top, at a reading width. */
.xrevamp-cover-text.xrevamp-cover-article { display: block; padding: 64px 48px 24px; }
.xrevamp-cover-article > * { width: min(640px, 100%); margin: 0 auto !important; font-size: inherit !important; line-height: inherit !important; }
/* Pinned, the article moves aside for the contents (toc.ts). */
#xrevamp-cover:has(.xrevamp-toc-open:not([hidden])) .xrevamp-cover-article { padding-left: 280px; }
#xrevamp-cover.xrevamp-toc-moving .xrevamp-cover-article { transition: padding-left 0.25s ease; }
.xrevamp-cover-actions { flex: none; height: 48px; display: flex; align-items: center; justify-content: center; }
.xrevamp-cover-actions > * { width: min(600px, 100% - 32px); margin: 0 !important; }
/* X colours its buttons and shows their names from script; the copies have no script. */
#xrevamp-cover [data-tip] { position: relative; overflow: visible !important; }
#xrevamp-cover [data-tip]::after {
  content: attr(data-tip);
  position: absolute;
  top: calc(50% + 20px);
  left: 50%;
  translate: -50% 0;
  padding: 4px 8px;
  border-radius: 16px;
  background: rgb(0 0 0 / 0.8);
  color: #fff;
  font: 11px/12px TwitterChirp, -apple-system, system-ui, sans-serif;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
}
#xrevamp-cover [data-tip]:hover::after { opacity: 1; transition: opacity 0.1s 0.4s; }
/* The collapsed post on the right, and its "Show more" in the look of X's own. */
html.xrevamp-sheet main .xrevamp-collapsed { max-height: var(--xrevamp-collapsed) !important; overflow: hidden !important; }
.xrevamp-show-more { display: block; align-self: flex-start; margin: 4px 0 0; padding: 0; border: 0; background: none; color: rgb(29, 155, 240); font: inherit; font-size: 15px; text-align: start; cursor: pointer; }
.xrevamp-show-more:hover { text-decoration: underline; }
/* The post page: only <main>, the popup's side column, at the right of the hole. X keeps the feed
   until the post page has loaded, then saves the feed's sizes and place for the way back: the
   feed keeps its width till then, unseen, or it is saved in a 350px column. */
html.xrevamp-sheet:has(.xrevamp-sheet-feed) main { visibility: hidden; }
html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) ${PAGE} { max-width: none !important; }
html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) ${PAGE} > div, html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) :has(> main) { display: block !important; }
html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) ${PAGE} > div > :first-child { position: fixed !important; visibility: hidden; }
html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) :has(> main) > aside { display: none !important; }
html.xrevamp-sheet:not(:has(.xrevamp-sheet-feed)) main {
  --x-timeline-max-width: ${POP.side}px;
  width: ${POP.side}px !important;
  max-width: ${POP.side}px !important;
  min-height: ${POP.vh}vh;
  margin: ${TOP} 0 ${TOP} calc(50vw + ${WIDTH} / 2 - ${POP.side}px) !important;
  border: 0 !important;
  background: var(--xrevamp-bg);
}
/* The page's title bar sticks to the top of the popup, not of the window. */
html.xrevamp-sheet ${PAGE_HEADER} { top: ${TOP} !important; }
`
// A click on these keeps what X does with it.
const INTERACTIVE = 'a, button, input, textarea, video, [role="button"]'
const BUTTONS = 'button, a, [role="button"]'
// The parts of a post that do something on a click, for clicks on the cover's copy.
const PARTS = 'a[href], [role="link"], [role="article"][data-href], button'
const CLOSE_ICON = 'M10.59 12 4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z'
const HIDE_ICON = 'M11.59 12L3.54 3.96l1.42-1.42L14.41 12l-9.45 9.46-1.42-1.42L11.59 12zm7 0l-8.05-8.04 1.42-1.42L21.41 12l-9.45 9.46-1.42-1.42L18.59 12z'
const SHOW_ICON = 'M12.04 2.54l1.42 1.42L5.41 12l8.05 8.04-1.42 1.42L2.59 12l9.45-9.46zm7 0l1.42 1.42L12.41 12l8.05 8.04-1.42 1.42L9.59 12l9.45-9.46z'

/**
 * In the viewer of an edited post, the same photo or video of the newer version that X's link
 * `href` ("View the latest post") points to; null for any other link.
 */
export function newerViewer(pathname: string, href: string, edits: unknown) {
  const shown = pathname.match(/^\/[^/]+\/status\/(\d+)(\/(?:photo|video)\/\d+)$/)
  const id = href.match(/^\/[^/]+\/status\/(\d+)$/)?.[1]
  if (!shown || !id || id === shown[1] || !Array.isArray(edits) || !edits.includes(id) || !edits.includes(shown[1])) return null
  return href + shown[2]
}

type Sheet = {
  backdrop: HTMLElement
  cover: HTMLElement
  actions?: Element // the post's real row of buttons, which the cover shows a copy of
  actionsHtml?: string
  from: string // the feed's path
  top: number // the feed's scroll position
  card: { href: string | null; top: number } // the post that was opened, and where it was in the window
  opened: number
  shown: boolean
  trail: string[] // the pages opened inside the sheet, one browser history entry each
  page?: { path: string; since: number; expanded?: true } // the post page that the sheet shows now; expanded after "Show more"
  lines: number // how many lines of text the card showed, for the collapsed post on the right
  closing?: true
  source?: Element // what the cover's text is a copy of
  toc: ReturnType<typeof createToc>
}

// Clone the path down to the grid shallowly so offscreen posts are never copied.
export function snapshotOf(source: Element, viewportHeight: number): HTMLElement {
  const grid = source.querySelector('.xrevamp-grid')
  const branch = new Map<Node, Node>()
  for (let node: Node | null = grid; node && node !== source && node.parentNode; node = node.parentNode) {
    branch.set(node.parentNode, node)
  }
  const copy = (node: Node): Node => {
    if (node === grid && grid) {
      const clone = grid.cloneNode(false) as HTMLElement
      clone.style.height = `${grid.getBoundingClientRect().height}px`
      clone.style.boxSizing = 'border-box'
      for (const cell of grid.children) {
        const box = cell.getBoundingClientRect()
        if (box.height > 0 && box.bottom > 0 && box.top < viewportHeight) clone.append(cell.cloneNode(true))
      }
      return clone
    }
    const next = branch.get(node)
    if (!next) return node.cloneNode(true)
    const clone = node.cloneNode(false)
    for (const child of node.childNodes) clone.appendChild(child === next ? copy(child) : child.cloneNode(true))
    return clone
  }
  return copy(source) as HTMLElement
}

export function installOverlay(store: Store, isReadingPositionReady: (top: number) => boolean) {
  addStyle(CSS)
  const root = document.documentElement
  let sheet: Sheet | null = null

  const cutHole = () => {
    if (!sheet || sheet.closing) return
    const { radius: r } = POP
    const w = Math.min(POP.width, (innerWidth * POP.vw) / 100) - 2 * r
    const h = (innerHeight * POP.vh) / 100 - 2 * r
    const x = (innerWidth - w) / 2
    const y = (innerHeight - h) / 2 - r
    const arc = `a${r} ${r} 0 0 1`
    sheet.backdrop.style.clipPath =
      `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z ` +
      `M${x} ${y}h${w}${arc} ${r} ${r}v${h}${arc} -${r} ${r}h-${w}${arc} -${r} -${r}v-${h}${arc} ${r} -${r}Z")`
  }

  // Copies carry no ids, and a copy of <main> is a <div>: X-Revamp's and X's lookups must not take it for the page.
  const copyOf = (source: Element, snapshot = false) => {
    let copy = snapshot ? snapshotOf(source, innerHeight) : source.cloneNode(true) as HTMLElement
    if (copy.tagName === 'MAIN') {
      const div = document.createElement('div')
      div.className = copy.className
      div.append(...copy.childNodes)
      copy = div
    }
    copy.removeAttribute('id')
    for (const element of copy.querySelectorAll('[id]')) element.removeAttribute('id')
    return copy
  }

  /** Shows the text and the buttons of `post`. */
  const setCover = (post: Element | null | undefined) => {
    if (!sheet || !post) return
    const [words, bar] = sheet.cover.children as unknown as [HTMLElement, HTMLElement]
    // A long-form article is shown whole: cover image, title and body with the posts it embeds.
    const article = articleOf(post)
    const text = article ?? postText(post)
    words.classList.toggle('xrevamp-cover-article', article !== null)
    // X adds an article's images after its text, so they count as a change too.
    const key = text ? `${text.querySelectorAll('img').length} ${text.textContent}` : ''
    if (text && key !== words.dataset.key) {
      words.dataset.key = key
      const top = words.scrollTop
      words.replaceChildren(copyOf(text))
      words.scrollTop = top
      sheet.source = text
      sheet.toc.update(article ? words : null)
      const length = text.textContent?.length ?? 0
      sheet.cover.style.setProperty('--xrevamp-cover-font', length < 60 ? '40px' : length < 240 ? '28px' : '20px')
    }
    const actions = postActions(post)
    // The row changes when the user likes the post or a count moves; then the copy follows.
    if (actions && (actions !== sheet.actions || actions.outerHTML !== sheet.actionsHtml)) {
      sheet.actions = actions
      sheet.actionsHtml = actions.outerHTML
      bar.replaceChildren(copyOf(actions))
      // The name of a button is the last sentence of its label: "12 Likes. Like" -> "Like".
      for (const button of bar.querySelectorAll(`:is(${BUTTONS})[aria-label]`)) {
        const name = button.getAttribute('aria-label')!.split(/[。.]\s*/).filter(Boolean).pop()
        if (name) button.setAttribute('data-tip', name)
      }
    }
  }

  // "Close" leaves the sheet in one step, however many replies the user opened inside it.
  const closeAll = () => {
    if (sheet?.shown && !sheet.closing) history.go(-Math.max(1, sheet.trail.length))
  }

  let wide = false // the side column is hidden; kept for the next sheet, as X's viewer does
  const toolButton = (label: string, path: string, run: () => void) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', label)
    button.setAttribute('data-tip', label)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    shape.setAttribute('d', path)
    svg.append(shape)
    button.append(svg)
    button.addEventListener('click', run)
    return button
  }

  const openSheet = (post: Element) => {
    const page = document.querySelector(PAGE)
    const main = page?.querySelector('main')
    const nav = page?.firstElementChild?.firstElementChild
    if (!main || !nav) return
    const backdrop = document.createElement('div')
    backdrop.id = 'xrevamp-backdrop'
    backdrop.setAttribute('aria-hidden', 'true')
    // The side column's box is as tall as the page; what shows is a sticky box in it, which
    // would not stick in the copy. The copy is of that box.
    const rail = [...nav.children].find((child) => getComputedStyle(child).position === 'sticky') ?? nav
    const page0 = getComputedStyle(document.body)
    for (const source of [rail, main]) {
      const rect = source.getBoundingClientRect()
      const copy = copyOf(source, true)
      copy.style.cssText = `position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;max-width:none;margin:0;`
      // The copy hangs from <body> and is no <main>: it takes the variables it had from its
      // ancestors and from rules on <main>, such as the width of the masonry's columns.
      const own = getComputedStyle(source)
      for (const name of own) {
        const value = own.getPropertyValue(name)
        if (name.startsWith('--') && value !== page0.getPropertyValue(name)) copy.style.setProperty(name, value)
      }
      backdrop.append(copy)
    }
    const cover = document.createElement('div')
    cover.id = 'xrevamp-cover'
    const words = document.createElement('div')
    words.className = 'xrevamp-cover-text'
    // The copy has no script, and its links would leave X for a full page load. A click on a link,
    // an image or an embedded post goes to the same part of the real post, and X handles it.
    words.addEventListener('click', (event) => {
      const copy = words.firstElementChild
      const part = (event.target as Element).closest(PARTS)
      if (!copy || !part || !copy.contains(part)) return
      event.preventDefault()
      const real = sheet?.source?.isConnected ? sheet.source.querySelectorAll<HTMLElement>(PARTS)[[...copy.querySelectorAll(PARTS)].indexOf(part)] : null
      real?.click()
    })
    const bar = document.createElement('div')
    bar.className = 'xrevamp-cover-actions'
    // The copy is the n-th button of the real row: pass the click on. X does the action.
    bar.addEventListener('click', (event) => {
      event.preventDefault()
      const index = [...bar.querySelectorAll(BUTTONS)].indexOf((event.target as Element).closest(BUTTONS)!)
      if (sheet?.actions?.isConnected) sheet.actions.querySelectorAll<HTMLElement>(BUTTONS)[index]?.click()
    })
    const tools = document.createElement('div')
    tools.className = 'xrevamp-cover-tools'
    const side = toolButton('', '', () => {
      wide = !wide
      showSide()
    })
    const showSide = () => {
      root.classList.toggle('xrevamp-sheet-wide', wide)
      for (const name of ['aria-label', 'data-tip']) side.setAttribute(name, t(wide ? 'showSide' : 'hideSide'))
      side.querySelector('path')!.setAttribute('d', wide ? SHOW_ICON : HIDE_ICON)
    }
    tools.append(toolButton(t('close'), CLOSE_ICON, closeAll), side)
    cover.append(words, bar, tools)
    const toc = createToc(store, words, () => {
      cover.classList.add('xrevamp-toc-moving')
      setTimeout(() => cover.classList.remove('xrevamp-toc-moving'), 300)
    })
    cover.append(toc.element)
    if (sheet) sheet.backdrop.remove() // a sheet that was still closing
    // The right side shows as many lines of the post as its card did.
    const cardText = articleOf(post) ? null : postText(post)
    const lineHeight = cardText ? parseFloat(getComputedStyle(cardText).lineHeight) : NaN
    const lines = cardText && lineHeight > 0 ? Math.max(1, Math.round(cardText.offsetHeight / lineHeight)) : 3
    const card = { href: post.getAttribute('data-href'), top: post.getBoundingClientRect().top }
    sheet = { backdrop, cover, from: location.pathname, top: scrollY, card, opened: Date.now(), shown: false, trail: [], lines, toc }
    // Gone with the feed when X swaps in the post page (see CSS).
    for (const list of document.querySelectorAll('.xrevamp-sheet-feed')) list.classList.remove('xrevamp-sheet-feed')
    post.closest('main ul')?.classList.add('xrevamp-sheet-feed')
    setCover(post)
    // At the end of <body>: X's menus and dialogs come later and sit above; lookups find the real page first.
    document.body.append(backdrop, cover)
    const theme = getComputedStyle(document.body)
    root.style.setProperty('--xrevamp-bg', theme.backgroundColor)
    root.style.setProperty('--xrevamp-fg', theme.color)
    root.classList.add('xrevamp-sheet')
    showSide()
    cutHole()
  }

  const closeSheet = (closing: Sheet) => {
    closing.closing = true
    root.classList.remove('xrevamp-sheet')
    for (const list of document.querySelectorAll('.xrevamp-sheet-feed')) list.classList.remove('xrevamp-sheet-feed')
    closing.cover.remove()
    const drop = () => {
      closing.backdrop.remove()
      if (sheet === closing) sheet = null
    }
    if (location.pathname !== closing.from) return drop()
    // Back on the feed: X builds a short list first, then asks for the feed again and builds it
    // whole; then images load and X moves the page as it measures the cards again, by rules for a
    // single column. So the opened card is held where it was until the user moves the page, ten
    // seconds at most. The copy shows the same picture and covers the page until the card is back.
    closing.backdrop.style.clipPath = ''
    const start = performance.now()
    let still = 0
    let moved = false
    const stop = () => void (moved = true)
    const inputs = ['wheel', 'keydown', 'pointerdown', 'touchstart'] as const
    for (const type of inputs) addEventListener(type, stop, { passive: true, once: true })
    const reveal = () => {
      const time = performance.now() - start
      const shown = !closing.backdrop.isConnected
      if (sheet !== closing || moved || location.pathname !== closing.from || time > 10000) {
        for (const type of inputs) removeEventListener(type, stop)
        return drop()
      }
      const href = closing.card.href
      const post = href ? [...document.querySelectorAll(`main ${POST}[data-href="${href}"]`)].find((element) => !element.closest('#xrevamp-backdrop')) : null
      if (post) {
        // X brings back its own place too, for up to five seconds: the estimated start of an entry,
        // which is wrong in lanes and pulls the page away again and again. X-Revamp's place wins.
        const list = findVirtualizer(post.closest('li') ?? post) as { scrollState?: unknown } | null
        if (list?.scrollState) list.scrollState = null
        const off = post.getBoundingClientRect().top - closing.card.top
        if (Math.abs(off) > 1) {
          scrollBy(0, off)
          still = 0
        } else still++
      } else if (!href && isReadingPositionReady(closing.top)) still++
      else if (Math.abs(scrollY - closing.top) > 2) scrollTo(0, closing.top) // brings the card's part of the feed in
      // X lays the cards out again a few times in the first second: a third of a second still.
      if (!shown && (still > 20 || time > 2500)) closing.backdrop.remove()
      requestAnimationFrame(reveal)
    }
    requestAnimationFrame(reveal)
  }

  // On the right, the post shows as much as its card did, then "Show more". All of it is loaded;
  // the rest is only out of sight until the click.
  const collapse = (post: Element, current: Sheet) => {
    const body = post.querySelector<HTMLElement>('[data-article-part="body"]') ?? postText(post)
    // Only the post the card showed: the line count is the card's.
    const on = store.get().sheetCollapse && current.trail.length === 1 && !current.page?.expanded && body !== null
    for (const old of document.querySelectorAll('main .xrevamp-collapsed')) if (old !== body || !on) old.classList.remove('xrevamp-collapsed')
    let more = document.querySelector('main .xrevamp-show-more')
    if (!on) return void more?.remove()
    const lineHeight = parseFloat(getComputedStyle(body.firstElementChild ?? body).lineHeight) || 24
    body.style.setProperty('--xrevamp-collapsed', `${current.lines * lineHeight}px`)
    body.classList.add('xrevamp-collapsed')
    if (body.scrollHeight <= body.clientHeight + 2) return void more?.remove() // it fits
    if (more?.previousElementSibling === body) return
    more?.remove()
    more = document.createElement('button')
    more.className = 'xrevamp-show-more'
    more.textContent = t('showMore')
    more.addEventListener('click', (event) => {
      event.stopPropagation() // not a click on the post
      if (current.page) current.page.expanded = true
      collapse(post, current)
    })
    body.after(more)
  }

  const syncSheet = () => {
    if (!sheet || sheet.closing) return
    const path = pagePath()
    // X's focus page of an article, opened from the popup: the popup waits, out of sight, and
    // shows again when the user leaves the focus page.
    const away = sheet.shown && isArticlePage(path)
    root.classList.toggle('xrevamp-sheet', !away)
    sheet.backdrop.style.display = sheet.cover.style.display = away ? 'none' : ''
    if (away) return
    if (/\/status\/\d+/.test(path) || (sheet.shown && feedKind(path) === 'keep')) {
      sheet.shown = true
      if (sheet.page?.path !== path) {
        sheet.page = { path, since: Date.now() }
        // The page before the last one again means "back"; any other page is a step forward.
        if (sheet.trail.at(-2) === path) sheet.trail.pop()
        else sheet.trail.push(path)
      }
      const post = document.querySelector(FOCAL)
      setCover(post)
      if (post) collapse(post, sheet)
      // On a new page X scrolls the post to just below the title bar, as if the bar were at the
      // top of the window. Here the bar is lower and would cover the post's first lines.
      const bar = document.querySelector(PAGE_HEADER)
      if (post && bar && Date.now() - sheet.page.since < 1000) {
        const covered = bar.getBoundingClientRect().bottom - post.getBoundingClientRect().top
        if (covered > 0 && covered < innerHeight / 4) scrollBy(0, -covered)
      }
      return
    }
    if (!sheet.shown && Date.now() - sheet.opened < 2000) return // X has not started the navigation yet
    closeSheet(sheet)
  }

  // The post that a media route shows, and its media.
  const viewerPost = () => location.pathname.match(/\/status\/(\d+)\/(?:photo|video)\/(\d+)/)
  let viewerToolbox: { host: HTMLElement; box: ReturnType<typeof createMediaToolbox> } | undefined
  const sync = () => {
    const { enabled, detailOverlay } = store.get()
    root.classList.toggle('xrevamp-overlay', enabled && detailOverlay)
    // The toolbox sits on the media pane.
    const viewer = enabled && isMediaLayer(location.pathname) ? document.querySelector(MEDIA_VIEWER) : null
    const pane = viewer ? viewerPane(viewer) : null
    if (pane && viewerToolbox?.host !== pane) {
      viewerToolbox?.box.element.remove()
      const data = () => {
        const match = viewerPost()
        return (match && mediaOfPost(match[1]!)) || { items: [], ctx: { authorID: 'x', tweetID: match?.[1] ?? 'post' } }
      }
      const index = () => Math.max(0, Number(viewerPost()?.[2] ?? 1) - 1)
      const box = createMediaToolbox({
        store,
        surface: pane,
        // The slide on show is the one X does not mark hidden.
        getTarget: () => pane.querySelector<HTMLElement>(VIEWER_MEDIA),
        getCurrent: () => {
          const { items } = data()
          const i = Math.min(index(), Math.max(0, items.length - 1))
          return items[i] ? { item: items[i], index: i } : undefined
        },
        getAll: () => data().items,
        getContext: () => data().ctx,
      })
      pane.append(box.element)
      viewerToolbox = { host: pane, box }
    } else if (!pane && viewerToolbox) {
      viewerToolbox.box.element.remove()
      viewerToolbox = undefined
    }
    viewerToolbox?.box.sync() // the slide on show may have changed
    syncSheet()
  }
  onPageChange(sync)
  store.subscribe(queuePageCheck)
  // "Back" must close the sheet before X draws the feed again, not one frame later.
  addEventListener('popstate', syncSheet)
  addEventListener('resize', cutHole)

  // Clicks that X-Revamp passes on to X must not be handled by X-Revamp again.
  let forwarding = false
  const forward = (element: HTMLElement) => {
    forwarding = true
    try {
      element.click()
    } finally {
      forwarding = false
    }
  }

  addEventListener(
    'click',
    (event) => {
      const { enabled, detailOverlay } = store.get()
      const target = event.target
      if (forwarding || !enabled || !detailOverlay || !(target instanceof Element)) return

      // A click beside the viewer closes it: X does that itself. Beside the sheet, X-Revamp does.
      if (target.id === 'xrevamp-backdrop') return closeAll()

      // X's link to the newer version of an edited post opens its page: the newer version has the
      // media too, so it opens in the viewer, at the same photo.
      const link = target.closest<HTMLAnchorElement>(`${MEDIA_VIEWER} a[href*="/status/"]`)
      const shown = link && viewerPost()
      if (link && shown) {
        const source = relaySource()
        const edits = source && resolve(source, tweetRecordId(shown[1]!), 2)?.edit_control?.edit_tweet_ids
        const path = newerViewer(location.pathname, link.getAttribute('href') ?? '', edits)
        const router = path ? findRouter() : null
        if (path && router) {
          event.preventDefault()
          event.stopPropagation()
          return void openViewer(router, path)
        }
      }

      // In the masonry feed, a click on a card opens the overlay instead of the post's page.
      // Inside the sheet the same holds for a post with media: it opens in the viewer.
      const inSheet = root.classList.contains('xrevamp-sheet')
      const post = target.closest(POST)
      if (!post || !post.closest(inSheet ? 'main' : 'main ul.xrevamp-grid')) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || getSelection()?.toString()) return
      // A link to the post itself, such as an article's preview or the time, is the post.
      const interactive = target.closest(INTERACTIVE)
      if (interactive && interactive.getAttribute('href') !== post.getAttribute('data-href')) return

      // The media of the post itself, not of a post it quotes.
      const own = (element: Element | null) => element && element.closest(POST) === post ? element : null
      const photo = [...post.querySelectorAll<HTMLAnchorElement>('a[href*="/photo/"]')].find(own)
      if (photo) {
        event.preventDefault()
        event.stopPropagation()
        return forward(photo)
      }
      const id = post.getAttribute('data-href')!.match(/^\/[^/]+\/status\/\d+/)?.[0]
      const video = [...post.querySelectorAll('video')].find(own)
      const router = video && id ? findRouter() : null
      if (router) {
        event.preventDefault()
        event.stopPropagation()
        return void openViewer(router, `${id}/video/1`)
      }
      // A text post: X opens its page, which the sheet lays out.
      if (!inSheet) openSheet(post)
    },
    true,
  )

  addEventListener('keydown', (event) => {
    // Escape first closes X's own dialog or menu, when one is open.
    const open = root.classList.contains('xrevamp-sheet') && !document.querySelector('[role="dialog"], [role="menu"]')
    if (event.key === 'Escape' && open) closeAll()
  })
}
