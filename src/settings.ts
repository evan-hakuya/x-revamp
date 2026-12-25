export const defaults = {
  enabled: true,
  masonryHome: true,
  masonryProfile: true,
  masonrySearch: true,
  masonryHistory: true,
  masonryLists: true,
  hideThreadReplies: false,
  detailOverlay: true,
  sheetCollapse: true, // the popup of a text or article post shows the post on its right collapsed, as its card did
  hoverPlay: 0,
  mediaCtrlPreview: false,
  mediaHoverPreview: 0,
  dockSearch: true,
  dockTop: true,
  dockRefresh: true,
  navNarrow: false, // also switched by a button at the top right of the navigation
  resumeForYou: false,
  resumeFollowing: false,
  resumeLists: false,
  cardMinWidth: 380, // the action bar of nearly every post fits at this width without dropping a count
  cardGap: 12,
  wideLayout: false,
  // General switches. The defaults are the values the owner had in Control Panel for Twitter,
  // except the navigation items: those stay visible until the user hides them.
  hideGrokNav: false,
  hideGrokDock: false,
  hideGrokExplain: false,
  hideGrokImagine: false,
  hideGrokOffers: false,
  hidePremiumNav: false,
  hideConnectNav: false,
  hideCreatorStudioNav: false,
  hideArticlesNav: false,
  hideBusinessNav: false,
  hideAdsNav: false,
  hideJobsNav: false,
  hideMoneyNav: false,
  hideExploreNav: false,
  hideNotificationsNav: false,
  hideMessagesNav: false,
  hideCallsNav: false,
  hideHistoryNav: false,
  hideProfileNav: false,
  hideListsNav: false,
  hideCommunitiesNav: false,
  hideSpacesNav: false,
  hideXRevampNav: false, // only takes effect when the userscript manager's menu has the entry
  hideChatDrawer: true,
  hideViews: true,
  hideReplyButton: false,
  hideRetweetButton: false,
  hideLikeButton: false,
  hideBookmarkButton: false,
  hideShareButton: false,
  hideViewActivity: true,
  shareImage: true, // "Share as image" in a post's ··· menu
  downloadExternal: false, // single files go to the browser's download API, where a downloader extension may take them
  downloadNameTemplate: '{{authorID}}-{{tweetID}}-{{index}}',
  debugLog: false, // records what happens to the timeline, for finding a problem (debuglog.ts)
  debugMarkKey: 'Alt+Shift+KeyM', // marks the moment in the debug log: modifiers and KeyboardEvent.code
  // The choices of the share window, remembered between uses; they are not in the settings window.
  shareReply: true,
  shareRetweet: true,
  shareLike: true,
  shareViews: true,
  shareBookmark: false,
  shareShare: false,
  shareGrid: '', // '', 'on' or 'off': '' follows mediaGrid
  shareAllImages: false,
  shareAllColumn: false, // all images in a column instead of a row
  shareHideReplies: '', // '', 'on' or 'off': '' follows hideThreadReplies
  shareHideQuote: '', // '', 'on' or 'off': '' follows hideQuotes
  articleTocPinned: false, // the contents of an article on the cover stay open; set by its pin
  hideSideSearch: false,
  hideSidePremium: true,
  hideSideTrends: true,
  hideSidePeople: true,
  hideSideFilters: true,
  hideSideFooter: true,
  hideSideOther: true,
  hideSubscribeButton: true,
  hideVerifiedCallout: true,
  hideAnalyticsNav: true,
  birdLogo: true,
  mediaGrid: true,
  navNormalFont: true,
  menuNormalFont: true,
  monochromeFollow: true,
  premiumCheck: true,
  hideExploreTabExplore: false,
  hideExploreTabTrending: true,
  hideExploreTabNews: true,
  hideExploreTabSports: true,
  hideExploreTabEntertainment: true,
  hideExploreTrends: true,
  hideExplorePeople: true,
  hideExploreOther: true,
  hideRetweets: true,
  hideSuggested: true,
  hidePrompts: true,
  hideMorePosts: true,
  hidePromoted: true,
  hideUnavailableQuotes: true,
  hideQuotes: false, // the quoted post inside a post; the post itself stays
  mutedQuotes: '', // account names, separated by spaces or commas
}

export type Settings = typeof defaults
export type Store = ReturnType<typeof createStore>

const KEY = 'xrevamp:settings'
// The script was called xnote up to v0.7. shortcut: remove with the `hideXnoteNav` line below a few versions after v0.8
const OLD_KEY = 'xnote:settings'

/** The master switches of the settings window, which are no settings themselves: each sets these at once. */
export const GROUPS = {
  hideGrok: ['hideGrokNav', 'hideGrokDock', 'hideGrokExplain', 'hideGrokImagine', 'hideGrokOffers'],
  hideUpsells: ['hidePremiumNav', 'hideSidePremium', 'hideSubscribeButton', 'hideVerifiedCallout', 'hideAnalyticsNav'],
} as const
// Switches of v0.5 and before that became several: their stored value goes to each of the new ones.
const SPLIT: Record<string, readonly (keyof Settings)[]> = {
  ...GROUPS,
  hideXnoteNav: ['hideXRevampNav'],
  hideSidebarContent: ['hideSideTrends', 'hideSidePeople', 'hideSideFilters', 'hideSideFooter', 'hideSideOther'],
  hideExplore: ['hideExploreTabTrending', 'hideExploreTabNews', 'hideExploreTabSports', 'hideExploreTabEntertainment', 'hideExploreTrends', 'hideExplorePeople', 'hideExploreOther'],
}

/** The settings in `stored`, with defaults for the rest; and how many of them it held. */
function pick(stored: any) {
  const values: Record<string, unknown> = { ...defaults }
  let found = 0
  for (const [old, keys] of Object.entries(SPLIT)) {
    if (typeof stored?.[old] === 'boolean') stored = { ...Object.fromEntries(keys.map((key) => [key, stored[old]])), ...stored }
  }
  for (const [key, fallback] of Object.entries(defaults)) {
    if (typeof stored?.[key] !== typeof fallback) continue
    values[key] = stored[key]
    found++
  }
  return { values: values as Settings, found }
}

function read(storage: Pick<Storage, 'getItem'>): Settings {
  try {
    return pick(JSON.parse(storage.getItem(KEY) ?? '{}')).values
  } catch {
    return { ...defaults } // corrupt stored data
  }
}

// shortcut: localStorage is lost when the user clears site data, move to GM storage if that hurts
export function createStore(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const old = storage.getItem(KEY) === null && storage.getItem(OLD_KEY)
  if (old) storage.setItem(KEY, old)
  const values = read(storage)
  const listeners = new Set<(values: Settings) => void>()
  const notify = () => { for (const listener of listeners) listener(values) }
  const save = () => {
    storage.setItem(KEY, JSON.stringify(values))
    notify()
  }
  return {
    get: () => values,
    /** Applies `changes` for a while without saving them, as the self-check does; returns the undo. */
    trial(changes: Partial<Settings>) {
      const before = { ...values }
      Object.assign(values, changes)
      notify()
      return () => {
        Object.assign(values, before)
        notify()
      }
    },
    set<K extends keyof Settings>(key: K, value: Settings[K]) {
      values[key] = value
      save()
    },
    setAll(changes: Partial<Settings>) {
      Object.assign(values, changes)
      save()
    },
    /** Replaces every setting with exported ones; throws, changing nothing, unless the text holds some. Returns how many it held. */
    load(text: string) {
      const parsed = JSON.parse(text)
      const { values: next, found } = pick(parsed)
      if (!found || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not X-Revamp settings')
      Object.assign(values, next)
      save()
      return found
    },
    /** Calls the listener now and after every change. */
    subscribe(listener: (values: Settings) => void) {
      listeners.add(listener)
      listener(values)
    },
  }
}
