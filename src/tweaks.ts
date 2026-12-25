import { BIRD_COMPOSE } from './classic-assets.ts'
import { onPageChange } from './page.ts'
import { pagePath } from './route.ts'
import type { Settings, Store } from './settings.ts'
import { type Action, action, BANNER, COMPOSE, DOCK, ENTRY_ITEM, findRouter, icon, NAV, POST, QUOTE, SIDEBAR, TIMELINE_ITEM, VIEWS } from './x.ts'

// The general switches. Features follow Control Panel for Twitter (MIT, Jonny Buchanan); the
// marks are those of X's new front end, from x.ts (see docs/x-web.md).
const MENU = '[role="menu"]'
const hide = (...selectors: string[]) => `${selectors.join(',\n')} { display: none !important; }`
const navItem = (link: string) => hide(`${NAV} ${link}`, `${MENU} ${link}`)
const button = (name: Action) => hide(`[role="group"] ${action(name)}`)
const mask = (path: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${path}"/></svg>`)}")`

const BIRD_LOGO =
  'M23.643 4.937c-.835.37-1.732.62-2.675.733.962-.576 1.7-1.49 2.048-2.578-.9.534-1.897.922-2.958 1.13-.85-.904-2.06-1.47-3.4-1.47-2.572 0-4.658 2.086-4.658 4.66 0 .364.042.718.12 1.06-3.873-.195-7.304-2.05-9.602-4.868-.4.69-.63 1.49-.63 2.342 0 1.616.823 3.043 2.072 3.878-.764-.025-1.482-.234-2.11-.583v.06c0 2.257 1.605 4.14 3.737 4.568-.392.106-.803.162-1.227.162-.3 0-.593-.028-.877-.082.593 1.85 2.313 3.198 4.352 3.234-1.595 1.25-3.604 1.995-5.786 1.995-.376 0-.747-.022-1.112-.065 2.062 1.323 4.51 2.093 7.14 2.093 8.57 0 13.255-7.098 13.255-13.254 0-.2-.005-.402-.014-.602.91-.658 1.7-1.477 2.323-2.41z'
// Twitter's birdhouse, selected and not selected.
const BIRD_HOME = [
  'M12 1.696L.622 8.807l1.06 1.696L3 9.679V19.5C3 20.881 4.119 22 5.5 22h13c1.381 0 2.5-1.119 2.5-2.5V9.679l1.318.824 1.06-1.696L12 1.696zM12 16.5c-1.933 0-3.5-1.567-3.5-3.5s1.567-3.5 3.5-3.5 3.5 1.567 3.5 3.5-1.567 3.5-3.5 3.5z',
  'M12 9c-2.209 0-4 1.791-4 4s1.791 4 4 4 4-1.791 4-4-1.791-4-4-4zm0 6c-1.105 0-2-.895-2-2s.895-2 2-2 2 .895 2 2-.895 2-2 2zm0-13.304L.622 8.807l1.06 1.696L3 9.679V19.5C3 20.881 4.119 22 5.5 22h13c1.381 0 2.5-1.119 2.5-2.5V9.679l1.318.824 1.06-1.696L12 1.696zM19 19.5c0 .276-.224.5-.5.5h-13c-.276 0-.5-.224-.5-.5V8.429l7-4.375 7 4.375V19.5z',
]
// The badge that Control Panel for Twitter draws for a paid blue tick.
const PAID_TICK =
  'M16.5 3H2v18h15c3.038 0 5.5-2.46 5.5-5.5 0-1.4-.524-2.68-1.385-3.65-.08-.09-.089-.22-.023-.32.574-.87.908-1.91.908-3.03C22 5.46 19.538 3 16.5 3zm-.796 5.99c.457-.05.892-.17 1.296-.35-.302.45-.684.84-1.125 1.15.004.1.006.19.006.29 0 2.94-2.269 6.32-6.421 6.32-1.274 0-2.46-.37-3.459-1 .177.02.357.03.539.03 1.057 0 2.03-.35 2.803-.95-.988-.02-1.821-.66-2.109-1.54.138.03.28.04.425.04.206 0 .405-.03.595-.08-1.033-.2-1.811-1.1-1.811-2.18v-.03c.305.17.652.27 1.023.28-.606-.4-1.004-1.08-1.004-1.85 0-.4.111-.78.305-1.11 1.113 1.34 2.775 2.22 4.652 2.32-.038-.17-.058-.33-.058-.51 0-1.23 1.01-2.22 2.256-2.22.649 0 1.235.27 1.647.7.514-.1.997-.28 1.433-.54-.168.52-.526.96-.992 1.23z'
// A timeline entry that filters.ts marked with what it is.
const entry = (kind: string) => `${ENTRY_ITEM}[data-xrevamp~="${kind}"]`
const marked = (kind: string) => hide(entry(kind))
// "Who to follow" in a timeline, by its "Show more" link: X's server sends it with the page, some
// 0.4 s before filters.ts can mark it.
const PEOPLE = ':has(a[href^="/i/connect_people"])'
const BLUE = 'var(--x-btn-brand, #1d9bf0)'
// The slides of X's carousel of a post's media, when there are several.
export const CAROUSEL = 'div:has(> div > div > div > a[data-engagement-action="media"]):has(> :nth-child(2))'

type Switch = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]

// Follow and Following on a person: the label names them by @handle, and only Following asks to confirm.
// X writes "color-scheme" on <html>, so CanvasText and Canvas are the theme's text and page colours.
const PERSON = 'button[data-slot="xds-button"][aria-label*="@"]'
export const FOLLOW = `${PERSON}.bg-btn-primary`
const FOLLOWING = `${PERSON}[aria-haspopup="dialog"]:not(:hover)`
// A window of the dock: its round frame, with the launcher button in it.
const dockItem = (iconName: string) => `${DOCK} > [data-slot="xds-dock-window"]:has(> [data-slot="xds-dock-launcher"] svg[data-icon^="${iconName}"])`
const GROK_BUTTON = `button:has(${icon('icon-logo-grok')}, ${icon('icon-logo-grok-fill')})`
// The row of tools under the box to write a post: photos, GIFs, "Generate image" and so on.
const COMPOSER_TOOLS = '[data-truncated-list]'

// The sidebar is a column: the search box, sections, and the footer. Each section by what it links to.
const SIDE_PREMIUM = ':has(a[href^="/i/premium_sign_up"])'
const SIDE_TRENDS = ':has(a[href*="src=trend_click"])'
const SIDE_PEOPLE = `:has(${PERSON})`
const SIDE_FILTERS = ':has(a[href^="/search-advanced"])'

// Explore: the tabs under the search box, then a list of trends, people and other entries.
// The switches for entries are for the first tab, a mix of everything: each other tab is one kind
// and has its own switch, so once shown it shows in full.
const EXPLORE_ITEM = `html.xrevamp-explore-mix ${TIMELINE_ITEM}`
const TREND = ':has(a[href*="src=trend_click"])' // a link, so trends are gone before the marks of filters.ts come
const EXPLORE_LIST = 'html.xrevamp-explore-mix main:not(dialog *) section' // the settings window has a <main> too
const exploreTab = (name: string) => `html.xrevamp-explore main [role="tab"][href="/explore/tabs/${name}"]`
// The tabs after the first, in X's order.
const OTHER_TABS = [
  ['hideExploreTabTrending', 'trending'], ['hideExploreTabNews', 'news'],
  ['hideExploreTabSports', 'sports'], ['hideExploreTabEntertainment', 'entertainment'],
] as const

const rules: Partial<Record<Switch, string>> = {
  hideGrokNav: navItem('a[href="/i/grok"]'),
  hideGrokDock: hide(dockItem('icon-logo-grok')),
  // "Explain this post", and the same mark on a profile and its hover card.
  hideGrokExplain: hide(`${GROK_BUTTON}:not(${DOCK} *, ${COMPOSER_TOOLS} *)`),
  hideGrokImagine: hide(
    `${COMPOSER_TOOLS} ${GROK_BUTTON}`,
    // "Edit image" on a photo, in menus and in the media viewer: every link that goes to Grok Imagine.
    'a:is([href^="/i/imagine"], [href^="https://grok.com/imagine"], [href^="/i/grok-redirect"])',
  ),
  // Grok Bot offers in the timeline, such as holiday shopping: a prompt whose button goes to a Grok page.
  hideGrokOffers: hide(`${entry('prompt')}:has(a[href*="grok"])`),
  hidePremiumNav: navItem('a[href^="/i/premium_sign_up"]'),
  hideConnectNav: navItem('a:is([href$="/i/connect_people"], [href$="/i/follow_people"])'),
  hideCreatorStudioNav: navItem('a[href$="/creators/studio"]'),
  hideArticlesNav: navItem('a[href="/compose/articles"]'),
  hideBusinessNav: navItem('a:is([href^="/i/premium-business"], [href^="/i/verified-orgs-signup"])'),
  hideAdsNav: navItem('a:is([href*="ads.twitter.com"], [href*="ads.x.com"])'),
  hideJobsNav: navItem('a[href="/jobs"]'),
  hideMoneyNav: navItem('a[href="/i/money"]'),
  hideExploreNav: navItem('a[href="/explore"]'),
  hideNotificationsNav: navItem('a[href="/notifications"]'),
  hideMessagesNav: navItem('a:is([href="/i/chat"], [href="/messages"])'),
  hideCallsNav: navItem('a[href="/i/calls"]'),
  hideHistoryNav: navItem('a:is([href="/i/history"], [href="/i/bookmarks"])'),
  hideProfileNav: hide(`${NAV} > a:has(${icon('icon-person')}, ${icon('icon-person-fill')})`),
  hideListsNav: navItem('a[href$="/lists"]'),
  hideCommunitiesNav: navItem('a[href$="/communities"]'),
  hideSpacesNav: navItem('a[href="/i/spaces/start"]'),
  // panel.ts marks the page once the manager's menu has the entry, so the panel stays reachable.
  hideXRevampNav: hide('html.xrevamp-menu #xrevamp-entry'),
  // Not shown, not removed: X keeps using the drawer's node. The buttons above it move down.
  hideChatDrawer: hide(dockItem('icon-chat')),
  hideViews: hide(`[role="group"] > div:has(> ${VIEWS})`),
  hideViewActivity: hide(`${MENU} [role="menuitem"]:has(${icon('icon-feather-scatter-plot')})`),
  // The buttons under a post: in the feed, on a post's page, in the media viewer and in a popup.
  hideReplyButton: button('reply'),
  hideRetweetButton: button('retweet'),
  hideLikeButton: button('like'),
  hideBookmarkButton: button('bookmark'),
  hideShareButton: button('share'),
  hideAnalyticsNav: hide(`${MENU} a[href="/i/account_analytics"]`),
  hideSubscribeButton: hide('header a[href^="/i/premium_sign_up"]'), // next to the page title
  hideVerifiedCallout: hide('[data-slot="xds-callout"]:has(a[href^="/i/premium_sign_up"])'), // "Get verified" on a profile
  // Not while the search popup of dock.ts borrows the box.
  hideSideSearch: hide(`html:not(.xrevamp-spotlight) ${SIDEBAR} div:has(> section, > nav) > div:has(form[role="search"])`),
  hideSidePremium: hide(`aside section${SIDE_PREMIUM}`),
  hideSideTrends: hide(`aside section${SIDE_TRENDS}`),
  hideSidePeople: hide(`aside section${SIDE_PEOPLE}`),
  hideSideFilters: hide(`aside section${SIDE_FILTERS}`),
  hideSideFooter: hide('aside nav'),
  hideSideOther: hide(`aside section:not(${SIDE_PREMIUM}, ${SIDE_TRENDS}, ${SIDE_PEOPLE}, ${SIDE_FILTERS})`),
  // The words, the page title and the favicon of the classic style are in filters.ts.
  // X's buttons take their colours from its design tokens: the primary one becomes its own brand blue.
  birdLogo: `
:root:root { --x-btn-primary: var(--x-btn-brand) !important; --x-btn-primary-hover: var(--x-btn-brand-hover) !important; --x-btn-primary-pressed: var(--x-btn-brand-pressed) !important; }
.bg-btn-primary { color: #fff !important; }
${icon('icon-logo-x')} path { fill: ${BLUE}; d: path("${BIRD_LOGO}"); }
/* X's newer navigation draws its logo from clipped squares, not one path: drawn over as a mask. */
a[href="/home"] > svg[viewBox="0 0 240 240"]:has(clipPath) > * { display: none; }
a[href="/home"] > svg[viewBox="0 0 240 240"]:has(clipPath) {
  background: ${BLUE};
  mask: url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${BIRD_LOGO}"/></svg>`)}") center / contain no-repeat;
}
${icon('icon-home-fill')} path { d: path("${BIRD_HOME[0]}"); }
${icon('icon-home')} path { d: path("${BIRD_HOME[1]}"); }
${COMPOSE} svg path:first-child { d: path("${BIRD_COMPOSE}"); fill-rule: nonzero; clip-rule: nonzero; }
${COMPOSE} svg path + path { display: none; }
/* The bar under the selected tab: X's text colour, Twitter's blue. */
[data-tab-underline] { background-color: ${BLUE} !important; }
/* On Twitter, Follow was outlined and Following filled. "html" makes these win over monochromeFollow. */
html ${FOLLOWING} { border-color: transparent !important; background-color: ${BLUE} !important; color: #fff !important; }
html ${FOLLOW} { border: 1px solid ${BLUE} !important; background-color: transparent !important; color: ${BLUE} !important; }
html ${FOLLOW}:hover { background-color: ${BLUE} !important; color: #fff !important; }`,
  // X draws ticks from a sprite; the blue (paid) one gets Control Panel's badge, gold and grey stay.
  premiumCheck: `svg:has(> use[href="#icon-verified-premium-color"]) { background-color: ${BLUE}; mask: ${mask(PAID_TICK)} center / contain no-repeat; }
svg > use[href="#icon-verified-premium-color"] { display: none; }`,
  hideRetweets: marked('retweet'),
  hideSuggested: hide(entry('suggest'), `${TIMELINE_ITEM}${PEOPLE}`),
  hidePrompts: marked('prompt'),
  hideMorePosts: marked('more'),
  hidePromoted: marked('promoted'),
  hideUnavailableQuotes: marked('tombstone'),
  // The quote, and its box when the box holds nothing else. Not in the share window, which has its own switch.
  hideQuotes: hide(`${QUOTE}:not(.xrevamp-share *)`, `${POST} div:has(> ${POST}:only-child):not([data-article-part] *, .xrevamp-share *)`),
  // In a thread card of the masonry, the posts after the first.
  hideThreadReplies: hide(`html.xrevamp-masonry ${TIMELINE_ITEM} > div > ${POST} ~ ${POST}`),
  // Its list too: skipExplore() below goes on to another tab, if one is left.
  hideExploreTabExplore: hide(exploreTab('for_you'), EXPLORE_LIST),
  ...Object.fromEntries(OTHER_TABS.map(([key, name]) => [key, hide(exploreTab(name))])),
  hideExploreTrends: hide(`${EXPLORE_ITEM}${TREND}`),
  hideExplorePeople: hide(`${EXPLORE_ITEM}[data-xrevamp~="suggest"]`, `${EXPLORE_ITEM}${PEOPLE}`),
  hideExploreOther: hide(`${EXPLORE_ITEM}:not(${TREND}, ${PEOPLE}, [data-xrevamp~="suggest"])`),
  // The labels get the page's base font size and the normal weight; the X-Revamp entry is a copy, so it too.
  navNormalFont: `${NAV} span[data-label] { font-size: 1rem !important; font-weight: normal !important; }`,
  menuNormalFont: '[data-slot="xds-menu-item"] { font-weight: normal !important; }',
  monochromeFollow: `
${FOLLOWING} { border-color: transparent !important; background-color: CanvasText !important; color: Canvas !important; }
${FOLLOW} { border: 1px solid color-mix(in srgb, CanvasText 30%, Canvas) !important; background-color: transparent !important; color: CanvasText !important; }
${FOLLOW}:hover { background-color: color-mix(in srgb, CanvasText 10%, transparent) !important; }`,
  // Several photos in a grid, as on Twitter, in the box X keeps for its carousel: two side by side,
  // three with the first in two rows, four in two rows. The carousel's arrows go.
  mediaGrid: `
${CAROUSEL} { display: grid !important; grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; gap: 2px; overflow: hidden !important; border-radius: 16px; }
${CAROUSEL} > * { width: auto !important; min-width: 0 !important; height: auto !important; aspect-ratio: auto !important; border-radius: 0 !important; }
${CAROUSEL}:has(> :nth-child(3):last-child) > :first-child { grid-row: span 2; }
${CAROUSEL} a[data-engagement-action="media"] { height: 100%; }
${CAROUSEL} :is(img, video) { width: 100% !important; height: 100% !important; object-fit: cover !important; }
div:has(> ${CAROUSEL}) { margin-inline: 0 !important; }
div:has(> div > ${CAROUSEL}) > :not(div) { display: none !important; }`,
}

/** Every part of the sidebar. */
export const SIDE_PARTS: Switch[] = ['hideSideSearch', 'hideSidePremium', 'hideSideTrends', 'hideSidePeople', 'hideSideFilters', 'hideSideFooter', 'hideSideOther']

// When every part is hidden, what held them goes too: a lone tab, a list that would keep
// asking for more entries because none takes any space, and the sidebar's column.
const together: [Switch[], string][] = [
  [OTHER_TABS.map(([key]) => key), hide('html.xrevamp-explore main [data-top-chrome]:has([role="tablist"])')],
  [['hideExploreTrends', 'hideExplorePeople', 'hideExploreOther'], hide(EXPLORE_LIST)],
  // The main column takes the sidebar's place, as on a masonry page (masonry.ts).
  [SIDE_PARTS, `
body > div:has(main ~ aside) { --x-main-column-width: 100% !important; }
html.xrevamp-wide body > div:has(main ~ aside) { max-width: none !important; }
${SIDEBAR} { display: none !important; }
main:has(~ aside) { --x-timeline-max-width: none; }
${BANNER} { aspect-ratio: auto; height: 200px; }`],
]

/** The switches that only hide things, with what each hides: for the self-check. */
export function hideSelectors() {
  const found: Partial<Record<Switch, string[]>> = {}
  for (const [key, css] of Object.entries(rules) as [Switch, string][]) {
    const match = /^([^{}]+)\{ display: none !important; \}$/.exec(css)
    if (match) found[key] = match[1]!.split(',\n').map((selector) => selector.trim())
  }
  return found
}

export function installTweaks(store: Store) {
  const style = document.createElement('style')
  document.documentElement.append(style) // <head> may not exist yet at document-start
  store.subscribe((values) => {
    const on = (Object.keys(rules) as Switch[]).filter((key) => values.enabled && values[key])
    // Account names are letters, digits and "_", so they are safe inside a selector.
    const muted = values.enabled ? values.mutedQuotes.toLowerCase().split(/[\s,@]+/).filter((name) => /^\w+$/.test(name)) : []
    const quotes = muted.length ? hide(...muted.map((name) => `${ENTRY_ITEM}[data-xrevamp-quote="${name}"]`)) : ''
    const whole = together.filter(([keys]) => keys.every((key) => on.includes(key))).map(([, css]) => css)
    style.textContent = [...on.map((key) => rules[key]), ...whole, quotes].join('\n')
  })

  onPageChange(() => {
    const root = document.documentElement.classList
    const path = pagePath()
    root.toggle('xrevamp-explore', path.startsWith('/explore'))
    const mix = /^\/explore(\/tabs\/for_you)?\/?$/.test(path)
    root.toggle('xrevamp-explore-mix', mix)
    if (mix) skipExplore()
  })

  // Explore opens on its first tab. With that one hidden, go on to the first tab that is not. The
  // entry in the history is replaced, so Back does not land on the hidden tab and come here again.
  let going = false
  const skipExplore = () => {
    const values = store.get()
    if (going || !values.enabled || !values.hideExploreTabExplore) return
    const next = OTHER_TABS.find(([key, name]) => !values[key] && document.querySelector(exploreTab(name)))
    const router = next && findRouter()
    if (!router) return
    going = true
    void router.navigate({ to: `/explore/tabs/${next[1]}`, replace: true }).finally(() => (going = false))
  }
}
