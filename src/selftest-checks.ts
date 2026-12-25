import { t, type MessageKey } from './i18n.ts'
import { feedKind, isArticlePage, type FeedKind } from './route.ts'
import type { Check, Outcome, Switch } from './selftest.ts'
import { CAROUSEL, hideSelectors, SIDE_PARTS } from './tweaks.ts'
import { X_ICONS } from './x-icons.ts'
import { ACTIONS, COMPOSE, DOCK, groupVideo, NAV, POST, RAIL, TIMELINE, TIMELINE_ITEM, VIEWS } from './x.ts'

// The checks that only read the page: X's marks, and what a switch changes on the page as it stands.

export const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
/** X's marks can sit on a wrapper without a box (display: contents): then its children tell. */
export const shown = (element: Element): boolean =>
  getComputedStyle(element).display === 'contents' ? [...element.children].some(shown) : element.checkVisibility({ visibilityProperty: true })
const found = (selector: string): Outcome => (all(selector).length ? null : `not found: ${selector}`)
const onFeed = (path: string) => feedKind(path) !== null && feedKind(path) !== 'keep'
const withNav = (path: string) => !isArticlePage(path) // X's focus page has nothing but the article
// The colour X's brand blue resolves to here, as an element would paint it.
const brandBlue = () => {
  const probe = document.body.appendChild(document.createElement('i'))
  probe.style.color = 'var(--x-btn-brand, #1d9bf0)'
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}
// The key tells apart switches whose labels are the same.
export const label = (key: MessageKey) => `${t(key)} (${key})`

/** A switch that hides things: some show while it is off, none while it is on. */
const hides = (key: Switch, selectors: string[]): Check => ({
  name: label(key as MessageKey),
  switch: key,
  run: (on) => {
    const elements = all(selectors.join(','))
    if (!elements.length) return 'skip' // nothing of it on this page
    const visible = elements.filter(shown).length
    if (on) return visible ? `${visible} of ${elements.length} still shown` : null
    return visible ? null : 'skip: hidden here by something else'
  },
})

export function checksFor(isBroken: () => boolean): Check[] {
  const cards = () => all(TIMELINE_ITEM).filter((li) => li.offsetHeight > 0)
  const masonry = (key: Switch, kind: FeedKind): Check => ({
    name: label(key as MessageKey),
    when: (path) => feedKind(path) === kind,
    switch: key,
    slow: true,
    run: (on) => {
      if (on && isBroken()) return 'the timeline virtualizer was not found'
      const active = document.documentElement.classList.contains('xrevamp-masonry')
      if (active !== on) return `masonry is ${active ? 'on' : 'off'}`
      if (!on) return null
      const lanes = Number(document.querySelector<HTMLElement>('ul.xrevamp-grid')?.style.getPropertyValue('--xrevamp-lanes'))
      return lanes >= 1 ? null : 'no lanes on the list'
    },
  })
  // The dock's buttons, in their order: search, back to top, refresh.
  const dockButton = (key: Switch, index: number): Check => ({
    name: label(key as MessageKey),
    when: onFeed,
    switch: key,
    run: (on) => {
      const button = document.querySelectorAll('#xrevamp-dock > *')[index]
      if (!button) return 'not found: #xrevamp-dock button'
      return shown(button) === on ? null : `shown: ${shown(button)}`
    },
  })
  return [
    // X's marks that X-Revamp finds its way by. One gone means X changed and X-Revamp needs an update.
    { name: 'NAV', when: withNav, run: () => found(NAV) },
    { name: 'RAIL', when: withNav, run: () => found(RAIL) },
    { name: 'COMPOSE', when: withNav, run: () => found(COMPOSE) },
    { name: 'DOCK', when: withNav, run: () => found(DOCK) },
    { name: 'TIMELINE', when: onFeed, run: () => found(TIMELINE) },
    {
      name: 'POST',
      when: onFeed,
      run: () => {
        const list = cards()
        if (list.length < 3) return 'skip' // still loading
        const posts = list.filter((li) => li.querySelector(POST)).length
        return posts * 2 >= list.length ? null : `${posts} of ${list.length} cards hold ${POST}`
      },
    },
    { name: 'ACTIONS', when: onFeed, run: () => (all(POST).length ? found(`${POST} ${ACTIONS}`) : 'skip') },
    // X's cards show no views since 2026-12 (docs/todo.md): skipped until they come back.
    { name: 'VIEWS', when: onFeed, run: () => (all(`${ACTIONS} ${VIEWS}`).length ? null : 'skip: X shows no views on its cards') },
    {
      // X-Revamp draws copies of X's icons; where X draws one too, they must still be the same.
      name: "X's icons",
      run: () => {
        const paths = (svg: Element) => [...svg.querySelectorAll('path')].map((path) => path.getAttribute('d')).join(' ')
        let compared = 0
        const changed = Object.entries(X_ICONS).filter(([name, markup]) => {
          const theirs = document.querySelector(`svg[data-icon="${name}"]`)
          if (!theirs) return false
          compared++
          const ours = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`, 'image/svg+xml').documentElement
          return paths(theirs) !== paths(ours)
        })
        if (!compared) return 'skip: X shows none of them here'
        return changed.length ? `X drew these otherwise: ${changed.map(([name]) => name).join(', ')}` : null
      },
    },
    {
      name: 'video group',
      when: onFeed,
      run: () => {
        const video = document.querySelector(`${TIMELINE_ITEM} video`)
        return !video ? 'skip' : groupVideo(video) ? null : "not found: X's group of videos"
      },
    },
    { name: 'X-Revamp entry', when: withNav, run: () => found('#xrevamp-entry') },
    { name: 'nav toggle', when: withNav, run: () => found('.xrevamp-nav-toggle') },
    { name: 'X-Revamp dock', when: onFeed, run: () => found('#xrevamp-dock') },

    // What each switch does on this page.
    masonry('masonryHome', 'home'),
    masonry('masonryProfile', 'profile'),
    masonry('masonrySearch', 'search'),
    masonry('masonryHistory', 'history'),
    masonry('masonryLists', 'list'),
    {
      name: label('wideLayout'),
      when: onFeed,
      switch: 'wideLayout',
      slow: true,
      run: (on) => (document.documentElement.classList.contains('xrevamp-wide') === on ? null : 'the page did not follow'),
    },
    {
      name: label('navNarrow'),
      when: withNav,
      switch: 'navNarrow',
      slow: true,
      run: (on) => {
        const rail = document.querySelector(RAIL)
        if (!rail) return `not found: ${RAIL}`
        const narrow = getComputedStyle(rail).getPropertyValue('--x-sidebar-expanded').trim() === '0'
        if (!on && narrow) return 'skip' // X itself draws it narrow in a small window
        return narrow === on ? null : `narrow: ${narrow}`
      },
    },
    dockButton('dockSearch', 0),
    dockButton('dockTop', 1),
    dockButton('dockRefresh', 2),
    {
      name: `${label('birdLogo')}: logo`,
      when: withNav,
      switch: 'birdLogo',
      run: (on) => {
        const logo = document.querySelector(`${RAIL} a[href="/home"]:not(${NAV} a) svg`)
        if (!logo) return 'no logo in the navigation'
        const path = logo.querySelector('path')
        const bird = getComputedStyle(logo).maskImage !== 'none' || (path !== null && getComputedStyle(path).getPropertyValue('d').includes('23.643'))
        return bird === on ? null : `the logo is ${bird ? 'the bird' : 'X'}`
      },
    },
    {
      name: `${label('birdLogo')}: favicon`,
      switch: 'birdLogo',
      slow: true,
      run: (on) => {
        const icons = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')]
        if (icons.some((link) => link.hasAttribute('data-codex-favicon-badge'))) return 'skip: the tool that drives this tab draws its own icon'
        const birds = icons.filter((link) => link.href.startsWith('data:')).length
        return birds === (on ? icons.length : 0) ? null : `${birds} of ${icons.length} are the bird`
      },
    },
    {
      name: `${label('birdLogo')}: tab`,
      switch: 'birdLogo',
      run: (on) => {
        const bar = all('[data-tab-underline]').find(shown)
        if (!bar) return 'skip'
        const blue = getComputedStyle(bar).backgroundColor === brandBlue()
        return blue === on ? null : `the tab bar is ${getComputedStyle(bar).backgroundColor}`
      },
    },
    {
      name: label('mediaGrid'),
      switch: 'mediaGrid',
      run: (on) => {
        const carousel = document.querySelector(CAROUSEL)
        if (!carousel) return 'skip'
        return (getComputedStyle(carousel).display === 'grid') === on ? null : `display: ${getComputedStyle(carousel).display}`
      },
    },
    {
      name: label('premiumCheck'),
      switch: 'premiumCheck',
      run: (on) => {
        const tick = document.querySelector('svg:has(> use[href="#icon-verified-premium-color"])')
        if (!tick) return 'skip'
        return (getComputedStyle(tick).maskImage !== 'none') === on ? null : 'the tick did not follow'
      },
    },
    {
      name: label('navNormalFont'),
      switch: 'navNormalFont',
      run: (on) => {
        const item = all(`${NAV} span[data-label]`).find(shown)
        if (!item) return 'skip'
        const normal = getComputedStyle(item).fontSize === getComputedStyle(document.documentElement).fontSize
        if (!on && normal) return 'skip' // X's own size is the same
        return normal === on ? null : `font-size: ${getComputedStyle(item).fontSize}`
      },
    },
    ...Object.entries(hideSelectors()).map(([key, selectors]) => hides(key as Switch, selectors)),
    {
      name: 'no sidebar: the page takes its place',
      when: (_path, stop) => stop === 'post',
      switch: 'hideSideSearch',
      given: Object.fromEntries(SIDE_PARTS.map((key) => [key, true])),
      slow: true,
      run: (on) => {
        const main = document.querySelector('main')!
        const fills = main.offsetWidth === main.parentElement!.offsetWidth
        return fills === on ? null : `main is ${main.offsetWidth} of ${main.parentElement!.offsetWidth}px`
      },
    },
  ]
}
