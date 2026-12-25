import { FOLLOW } from './tweaks.ts'
import { isMediaLayer } from './route.ts'
import type { Check, Outcome, Switch } from './selftest.ts'
import { all, label, shown } from './selftest-checks.ts'
import { GROUPS, type Store } from './settings.ts'
import { BUTTONS } from './share-image.ts'
import { ACTIONS, FOCAL, findRouter, MEDIA_TILE, MEDIA_VIEWER, MENU, MENU_ITEM, MENU_TRIGGER, MORE, POST, postText, QUOTE, SIDEBAR, TIMELINE_ITEM } from './x.ts'

// The pages the self-check goes through, and the checks that click. Only menus, popups, tabs and
// X-Revamp's own buttons are clicked: never an item of a menu of X, a like, a follow or a post (ADR-0001).

/** The switches only a person can check: this one hands a file to another program. */
export const PLAYBOOK: Switch[] = ['downloadExternal', 'debugLog']
export const RESUME = [
  { key: 'resumeForYou', tab: 0 },
  { key: 'resumeFollowing', tab: 1 },
  { key: 'resumeLists', tab: 2 },
] as const

/** `own`: the page shows what the account keeps there, which may be nothing. */
export type Stop = { name: string; path: string; own?: true; tab?: number; open?: () => Promise<unknown>; leave?: () => void }
const POSTS_OF = '/Khazix0918'
const ARTICLE = '2124680457623425334'
export const STOPS: Stop[] = [
  { name: 'home', path: '/home', tab: 0 },
  { name: 'home, ··· open', path: '/home', tab: 0, open: async () => openMenu(caretOf(card(() => true))), leave: () => closeMenu() },
  { name: 'home, More open', path: '/home', tab: 0, open: async () => openMenu(document.querySelector<HTMLElement>(MORE)), leave: () => closeMenu() },
  { name: 'following', path: '/home', tab: 1 },
  { name: 'list', path: '/home', tab: 2 },
  { name: 'profile', path: POSTS_OF },
  { name: 'post', path: `${POSTS_OF}/status/${ARTICLE}` },
  { name: 'article', path: `${POSTS_OF}/article/${ARTICLE}` },
  { name: 'explore', path: '/explore' },
  { name: 'search', path: '/search?q=twitter' },
  { name: 'history', path: '/i/history/likes', own: true },
]

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** Waits until `test` gives something; null when it does not within `ms`. */
async function until<T>(test: () => T | null | undefined | false, ms = 8000): Promise<T | null> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const found = test()
    if (found) return found
  }
  return null
}

/**
 * A click as a person makes it, the press first: X-Revamp keeps the feed in place, for up to a minute
 * after a load, until the user touches the page.
 */
function press(element: HTMLElement | null | undefined) {
  element?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  element?.click()
}

/** The posts of the timeline on screen or near it, the ones in the window first. Entries that X-Revamp can hide are left out. */
function cards() {
  const posts = all(`${TIMELINE_ITEM}:not([data-xrevamp]:not([data-xrevamp=""]))`)
    .filter((li) => li.offsetHeight > 0)
    .map((li) => li.querySelector<HTMLElement>(POST))
    .filter((post): post is HTMLElement => post !== null)
  const inside = (post: HTMLElement) => post.getBoundingClientRect().top > 60 && post.getBoundingClientRect().top < innerHeight - 150
  return [...posts.filter(inside), ...posts.filter((post) => !inside(post))]
}
const card = (test: (post: HTMLElement) => unknown) => cards().find((post) => test(post)) ?? null
const isText = (post: HTMLElement) => postText(post) && !post.querySelector(`${MEDIA_TILE}, [data-article-part], ${QUOTE}, a[href*="/photo/"]`)
const hasPhoto = (post: HTMLElement) => postText(post) && post.querySelector('a[href*="/photo/"]') && !post.querySelector(`video, ${QUOTE}`)
const hasPhotos = (post: HTMLElement) => hasPhoto(post) && post.querySelector('a[href*="/photo/2"]')

const caretOf = (post: Element | null) => [...(post?.querySelectorAll<HTMLElement>(MENU_TRIGGER) ?? [])].find((button) => !button.closest(ACTIONS)) ?? null
let opened: HTMLElement | null = null
async function openMenu(trigger: HTMLElement | null) {
  // A button that does not open a menu could do anything.
  if (!trigger?.matches('[aria-haspopup="menu"]')) return null
  opened = trigger
  trigger.click()
  const menu = await until(() => document.querySelector(MENU)?.querySelector('[role="menuitem"]') && document.querySelector(MENU), 3000)
  await sleep(300) // X-Revamp adds its items on the next page check
  return menu
}
async function closeMenu() {
  if (document.querySelector(MENU)) opened?.click()
  await until(() => !document.querySelector(MENU), 2000)
}

const postsReady = () => cards().length >= 3
/** Goes to a stop within X's app and waits for its content. Returns what did not come, as an outcome. */
export async function visit(stop: Stop): Promise<Outcome> {
  await until(() => !document.hidden, 600000) // X and the masonry stand still in a hidden tab
  if (location.pathname + location.search !== stop.path) {
    const router = await until(() => findRouter())
    if (!router) return 'the router was not found'
    const old = document.querySelector('main')?.firstElementChild
    router.history.push(stop.path)
    // The page before stays on screen until the next one is there.
    if (old) await until(() => !old.isConnected, 8000)
  }
  const tabs = () => all('main [role="tab"]')
  if (stop.tab !== undefined) {
    if (!(await until(() => tabs().length > 1, 15000))) return 'the tabs did not come'
    await sleep(1500) // after a load X first shows For you, then the tab it remembers
    if (!tabs()[stop.tab]) return 'skip'
    const selected = () => tabs()[stop.tab!]?.getAttribute('aria-selected') === 'true'
    if (!selected()) {
      press(tabs()[stop.tab])
      if (!(await until(selected, 5000))) return 'the tab did not open'
      await sleep(1500) // the posts of the tab before go away
    }
  }
  const ready: () => Element | boolean | null = /\/status\//.test(stop.path) ? () => document.querySelector(FOCAL)
    : /\/article\//.test(stop.path) ? () => document.querySelector('[data-article-part="body"]')
    : stop.path === '/explore' ? () => document.querySelector('main section')
    : postsReady
  if (!(await until(ready, 20000))) return stop.own ? 'skip: fewer than three posts here' : 'the page did not load'
  await sleep(1500)
  return stop.open && !(await stop.open()) ? 'the menu did not open' : null
}

/** Back to the feed a popup or a page was opened from. */
async function back(path: string) {
  if (location.pathname === path) return
  history.back()
  await until(() => location.pathname === path && !document.querySelector('#xrevamp-backdrop, #xrevamp-cover') && postsReady(), 12000)
  await sleep(500)
}
/** Clicks the text of a post, waits for what opens, looks at it, and goes back. */
async function onPost(post: HTMLElement | null, ready: () => Element | false | null, look: () => Outcome | Promise<Outcome>): Promise<Outcome> {
  const text = post && postText(post)
  if (!text) return 'skip'
  const from = location.pathname
  text.click()
  const came = await until(ready)
  await sleep(700)
  const note = came ? await look() : `nothing opened, at ${location.pathname}`
  await back(from)
  return note
}
const postPage = () => /\/status\/\d+$/.test(location.pathname) && document.querySelector(FOCAL)
const isSheet = () => document.documentElement.classList.contains('xrevamp-sheet') && document.querySelector('#xrevamp-cover') !== null

/** Opens the share window of a post, looks at the picture, and closes it. */
async function inShare(post: HTMLElement | null, look: (picture: HTMLElement) => Outcome): Promise<Outcome> {
  if (!post) return 'skip'
  await openMenu(caretOf(post))
  const item = document.querySelector<HTMLElement>('.xrevamp-share-item')
  if (!item) return (await closeMenu(), 'no item in the menu')
  item.click()
  const dialog = await until(() => document.querySelector<HTMLDialogElement>('dialog.xrevamp-share[open]'), 3000)
  const picture = dialog?.querySelector<HTMLElement>('.xrevamp-share-card')
  const note = picture ? look(picture) : 'the window did not open'
  dialog?.close()
  await until(() => !document.querySelector(MENU), 2000)
  return note
}

/** The post at the top of the window. */
const topPost = () => {
  let best: { id: string; offset: number } | undefined
  for (const post of cards()) {
    const offset = post.getBoundingClientRect().top
    const id = post.getAttribute('data-href')?.match(/\/status\/(\d+)/)?.[1]
    if (id && offset >= 0 && offset < innerHeight && (!best || offset < best.offset)) best = { id, offset }
  }
  return best
}
const offsetOf = (id: string) => cards().find((post) => post.getAttribute('data-href')?.endsWith(`/status/${id}`))?.getBoundingClientRect().top
async function scrollDown(screens: number) {
  dispatchEvent(new Event('wheel')) // as a person scrolls, see press()
  for (let i = 0; i < screens; i++) {
    scrollBy(0, innerHeight * 0.8)
    await sleep(500)
  }
  await sleep(1500) // images load, and X-Revamp notes the place once the page is still
}
/** How far a post is from where it was, once it has settled. */
async function moved(place: { id: string; offset: number }, most: number, ms: number): Promise<Outcome> {
  const off = () => {
    const now = offsetOf(place.id)
    return now === undefined ? null : Math.round(now - place.offset)
  }
  const there = await until(() => off() !== null && Math.abs(off()!) <= most, ms)
  return there ? null : off() === null ? 'the post is not on the page' : `the post is ${off()}px off`
}
export async function rememberPlace() {
  await scrollDown(3)
  return topPost()
}
export const samePlace = (place: { id: string; offset: number }) => moved(place, 8, 20000)

/** The checks that click, in the order they run. */
export function interactions(store: Store): Check[] {
  const home = (_: string, stop: string) => stop === 'home'
  const at = (...stops: string[]) => (_: string, stop: string) => stops.includes(stop)
  return [
    {
      name: label('detailOverlay'),
      when: home,
      switch: 'detailOverlay',
      run: (on) => onPost(card(isText), postPage, () => (isSheet() === on ? null : on ? "X's own page opened" : 'the popup opened')),
    },
    {
      name: label('sheetCollapse'),
      when: home,
      switch: 'sheetCollapse',
      run: (on) => onPost(card(isText), postPage, () => ((document.querySelector('main .xrevamp-collapsed') !== null) === on ? null : `folded: ${!on}`)),
    },
    {
      name: 'popup: the feed stays in place',
      when: home,
      run: async () => {
        const post = card(isText)
        const id = post?.getAttribute('data-href')?.match(/\d+$/)?.[0]
        if (!post || !id) return 'skip'
        const place = { id, offset: post.getBoundingClientRect().top }
        return (await onPost(post, postPage, () => null)) ?? (await moved(place, 4, 5000))
      },
    },
    ...(['photo', 'video'] as const).map((kind): Check => ({
      name: `popup: ${kind}`,
      when: home,
      run: () =>
        onPost(card(kind === 'photo' ? hasPhoto : (post) => postText(post) && post.querySelector('video') && !post.querySelector(QUOTE)), () => isMediaLayer(location.pathname) && document.querySelector(MEDIA_VIEWER), () => {
          const width = document.querySelector(MEDIA_VIEWER)!.getBoundingClientRect().width
          return width < innerWidth * 0.95 ? null : `as wide as the window: ${Math.round(width)}px`
        }),
    })),
    {
      name: label('mediaCtrlPreview'),
      when: home,
      switch: 'mediaCtrlPreview',
      run: async (on) => {
        const tile = card(hasPhoto)?.querySelector(MEDIA_TILE)
        if (!tile) return 'skip'
        // X-Revamp's listener was added first; what it lets through must not reach X, which would open a tab.
        const stop = (event: Event) => (event.preventDefault(), event.stopImmediatePropagation())
        addEventListener('click', stop, true)
        tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
        removeEventListener('click', stop, true)
        const dialog = document.querySelector<HTMLDialogElement>('dialog.xrevamp-media-preview')
        dialog?.close()
        await sleep(200)
        return (dialog !== null) === on ? null : `enlarged: ${dialog !== null}`
      },
    },
    {
      name: label('shareImage'),
      when: at('home', 'post'),
      switch: 'shareImage',
      run: async (on) => {
        if (!(await openMenu(caretOf(document.querySelector(FOCAL) ?? card(() => true))))) return 'the menu did not open'
        const item = document.querySelector(`${MENU} .xrevamp-share-item`)
        await closeMenu()
        return (item !== null) === on ? null : `in the menu: ${item !== null}`
      },
    },
    {
      name: "menus of Repost and Share: only X's items",
      when: home,
      run: async () => {
        const buttons = [...(card(() => true)?.querySelectorAll<HTMLElement>(`${ACTIONS} ${MENU_TRIGGER}`) ?? [])]
        for (const button of buttons) {
          const menu = await openMenu(button)
          const ours = menu?.querySelector('.xrevamp-share-item, .xrevamp-dl-item')
          await closeMenu()
          if (ours) return `${button.getAttribute('aria-label')}: ${ours.textContent}`
        }
        return buttons.length ? null : 'skip'
      },
    },
    ...BUTTONS.map(([key, part]): Check => ({
      name: `${label('shareAsImage')}: ${label(key)}`,
      when: home,
      switch: key,
      run: (on) =>
        inShare(card(isText), (picture) => {
          const button = picture.querySelector(`${ACTIONS} ${part}`)
          if (!button) return 'skip'
          return shown(button) === on ? null : `shown: ${!on}`
        }),
    })),
    {
      name: label('shareAllImages'),
      when: at('home', 'following', 'list', 'profile', 'search'),
      switch: 'shareAllImages',
      run: (on) => inShare(card(hasPhotos), (picture) => ((picture.querySelector('.xrevamp-share-all') !== null) === on ? null : `all: ${!on}`)),
    },
    {
      name: label('shareAllColumn'),
      when: at('home', 'following', 'list', 'profile', 'search'),
      switch: 'shareAllColumn',
      given: { shareAllImages: true },
      run: (on) => inShare(card(hasPhotos), (picture) => ((picture.querySelector('.xrevamp-share-all.column') !== null) === on ? null : `column: ${!on}`)),
    },
    {
      name: label('menuNormalFont'),
      when: at('home, ··· open'),
      switch: 'menuNormalFont',
      run: (on) => {
        const weight = getComputedStyle(document.querySelector(`${MENU} ${MENU_ITEM}`)!).fontWeight
        if (!on && weight === '400') return "skip: X's own weight is the same"
        return (weight === '400') === on ? null : `font-weight: ${weight}`
      },
    },
    {
      name: label('monochromeFollow'),
      switch: 'monochromeFollow',
      given: { birdLogo: false },
      slow: true, // X fades a button's colours
      run: (on) => {
        const button = all(FOLLOW).find(shown)
        if (!button) return 'skip'
        const outlined = getComputedStyle(button).borderTopWidth === '1px' && getComputedStyle(button).backgroundColor === 'rgba(0, 0, 0, 0)'
        return outlined === on ? null : `outlined: ${outlined}`
      },
    },
    {
      name: label('articleTocPinned'),
      when: at('article'),
      covers: 'articleTocPinned',
      run: async () => {
        const toc = document.querySelector('.xrevamp-toc-page')
        const pin = toc?.querySelector<HTMLElement>('button[aria-pressed]')
        if (!toc || !pin) return 'no contents beside the article'
        for (const wanted of [!store.get().articleTocPinned, store.get().articleTocPinned]) {
          pin.click()
          if (toc.classList.contains('xrevamp-toc-open') !== wanted) return `pinned: ${!wanted}`
        }
        return null
      },
    },
    {
      name: 'settings window',
      when: home,
      run: async () => {
        document.querySelector<HTMLElement>('#xrevamp-entry')?.click()
        const dialog = await until(() => document.querySelector<HTMLDialogElement>('dialog#xrevamp-panel[open]'), 2000)
        if (!dialog) return 'it did not open'
        const heading = dialog.querySelector('h2')!
        const back = dialog.querySelector<HTMLElement>('header button')!
        const note = (() => {
          const toggle = dialog.querySelector('input[type="checkbox"]')
          if (!toggle || getComputedStyle(toggle).width !== '34px') return "the switches are not X's"
          if ([...dialog.querySelectorAll('nav button')].some((tab) => !tab.querySelector('svg path'))) return 'a category has no icon'
          for (const [group, keys] of Object.entries(GROUPS)) {
            const master = dialog.querySelector<HTMLInputElement>(`[data-group="${group}"] input`)!
            for (const on of [!master.checked, master.checked]) {
              master.click()
              if (keys.some((key) => store.get()[key] !== on)) return `${group} did not set its switches`
            }
          }
          // A page behind a › row: it opens with its title and a back button, and back returns.
          const drill = [...dialog.querySelectorAll<HTMLElement>('main .xrevamp-drill')].find((row) => row.offsetHeight > 0)
          if (!drill) return null
          const title = heading.textContent
          drill.click()
          const rows = [...dialog.querySelectorAll<HTMLElement>('main .xrevamp-open > label')].filter((row) => row.offsetHeight > 0)
          if (back.hidden || heading.textContent === title || !rows.length) return 'the page behind › did not open'
          back.click()
          return back.hidden && heading.textContent === title ? null : 'back did not return'
        })()
        dialog.close()
        return note
      },
    },
    {
      name: 'search popup',
      when: home,
      run: async () => {
        const open = () => document.documentElement.classList.contains('xrevamp-spotlight')
        document.querySelectorAll<HTMLElement>('#xrevamp-dock button')[0]?.click()
        await sleep(500)
        const box = document.querySelector(`${SIDEBAR} form[role="search"]`)
        const note = !open() ? 'it did not open' : box && shown(box) ? null : 'no search box'
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        return note ?? (open() ? 'Escape did not close it' : null)
      },
    },
    {
      name: 'navigation narrow and back: the feed stays in place',
      when: home,
      run: async () => {
        await scrollDown(2)
        const place = topPost()
        if (!place) return 'skip'
        for (let i = 0; i < 2; i++) {
          document.querySelector<HTMLElement>('.xrevamp-nav-toggle')?.click()
          await sleep(1200)
          if (i === 0 && offsetOf(place.id) === undefined) return 'narrow: the post is not on the page'
        }
        return moved(place, 4, 3000)
      },
    },
    {
      name: 'back to top',
      when: home,
      run: async () => {
        if (scrollY < 100) await scrollDown(1)
        press(document.querySelectorAll<HTMLElement>('#xrevamp-dock button')[1])
        await sleep(500)
        return scrollY === 0 ? null : `at ${Math.round(scrollY)}px`
      },
    },
    {
      // The last check on Explore: it leaves the page on another tab.
      name: 'Explore goes on to the first tab that is not hidden',
      when: at('explore'),
      switch: 'hideExploreTabExplore',
      given: { hideExploreTabTrending: true },
      slow: true,
      run: async (on) => {
        if (on) await until(() => location.pathname !== '/explore', 3000)
        const wanted = on ? '/explore/tabs/news' : '/explore'
        return location.pathname === wanted ? null : `at ${location.pathname}`
      },
    },
  ]
}
