import { BIRD_ICON, BIRD_ICON_UNREAD } from './classic-assets.ts'
import { pickLang, type Lang } from './i18n.ts'
import { onPageChange, queuePageCheck } from './page.ts'
import type { Store } from './settings.ts'
import { COMPOSE, ENTRY_ITEM, findVirtualizer, MENU_ITEM, relaySource, timelineEntry, TIMELINE_ITEM, tweetRecordId, walk, type Virtualizer } from './x.ts'

/** What X's store says about the post of an entry. `quotedType` is the typename of the post it quotes. */
export type PostFacts = { retweet: boolean; quotedType?: string; quotedName?: unknown }

/**
 * What a timeline entry is, for the switches that hide entries. `entryId` is X's own id of the
 * entry, such as "who-to-follow-123"; `post` is set when the entry is a post.
 */
export function kindsOf(entryId: string, post: PostFacts | null) {
  const kinds: string[] = []
  if (/^promoted-|-promoted-/i.test(entryId)) kinds.push('promoted')
  if (/who-to-(follow|subscribe)|community-to-join|suggest/i.test(entryId)) kinds.push('suggest')
  if (/messageprompt|inlineprompt|relevanceprompt/i.test(entryId)) kinds.push('prompt')
  if (/tweetdetailrelatedtweets/i.test(entryId)) kinds.push('more')
  if (post?.retweet) kinds.push('retweet')
  // shortcut: the typenames of a quote X will not show are a guess from the old API; check them when one turns up.
  if (/Tombstone|Unavailable/.test(post?.quotedType ?? '')) kinds.push('tombstone')
  const quoted = post?.quotedName
  return { kinds, quoted: typeof quoted === 'string' ? quoted.toLowerCase() : undefined }
}

// The words X changed when it stopped being Twitter, by interface language.
const WORDS: Record<Lang, [RegExp, string][]> = {
  'zh-Hans': [[/发帖/g, '发推'], [/转帖/g, '转推'], [/帖子/g, '推文']],
  'zh-Hant': [[/貼文/g, '推文'], [/轉發/g, '轉推']],
  en: [
    [/\bReposts\b/g, 'Retweets'], [/\bRepost\b/g, 'Retweet'], [/\breposted\b/g, 'Retweeted'],
    [/\bPosts\b/g, 'Tweets'], [/\bPost\b/g, 'Tweet'], [/\bposts\b/g, 'Tweets'], [/\bpost\b/g, 'Tweet'],
  ],
}

// Wording that changes as a whole: the old word is not the new word with one part replaced.
const WHOLE: Record<Lang, Record<string, string>> = {
  'zh-Hans': { 引用: '引用推文', 帖子活动: '推文互动', 'X 上的直播': 'Twitter 上的直播' },
  'zh-Hant': { 引用: '引用推文', 'X 上的直播': 'Twitter 上的直播' },
  en: { Quote: 'Quote Tweet', Quotes: 'Quote Tweets', 'Post engagements': 'Tweet interactions', 'Live on X': 'Live on Twitter' },
}

export function classicWords(text: string, lang: Lang) {
  return WHOLE[lang][text.trim()] ?? WORDS[lang].reduce((result, [from, to]) => result.replace(from, to), text)
}

// Where X's own wording is. Never the text of posts, names or anything else a person wrote:
// a heading or a button can hold a person's name, so those only count when they are one of the words alone.
const ALONE = 'main :is(h1, h2), button[data-slot="xds-button"]'
// The count under a profile's name in its sticky bar, "987 posts": it has no mark, so only a number and a word count.
const COUNT = 'main > div > div > div > div:not(:has(*))'
const WORDING = [COMPOSE, ALONE, COUNT, 'main [role="tablist"] [role="tab"]', MENU_ITEM, '[role="tooltip"]', 'aside h2'].join(',')

export function installFilters(store: Store) {
  store.subscribe(queuePageCheck) // a switch that hides entries changes their sizes
  // X rewrites its favicon links while it loads and on new notifications. The bird goes back in
  // the same task, before the browser picks up X's .ico, so the head is watched on its own.
  let head: MutationObserver | undefined
  const favicon = () => {
    const bird = store.get().enabled && store.get().birdLogo
    // X shows unread notifications as "(3)" in the title and as a dot on the favicon.
    const wanted = /^\(\d/.test(document.title) ? BIRD_ICON_UNREAD : BIRD_ICON
    for (const link of document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')) {
      if (bird && link.href !== wanted) {
        // X's icons are URLs; any other data: icon is a browser's own badge, left alone
        if (!link.href.startsWith('data:')) link.dataset.xrevampHref = link.href
        else if (link.href !== BIRD_ICON && link.href !== BIRD_ICON_UNREAD) continue
        link.href = wanted
      } else if (!bird && link.dataset.xrevampHref) {
        link.href = link.dataset.xrevampHref
        delete link.dataset.xrevampHref
      }
    }
  }

  onPageChange(() => {
    const values = store.get()
    const classic = values.enabled && values.birdLogo
    if (!head && document.head) {
      head = new MutationObserver(favicon)
      head.observe(document.head, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['href', 'rel'] })
    }
    if (document.head) favicon()
    if (!values.enabled) return

    // Mark each entry with what it is. The style rules in tweaks.ts hide by these marks. X reuses
    // list items for other entries, so an item is marked again when its entry changes.
    const source = relaySource()
    for (const item of document.querySelectorAll<HTMLElement>(ENTRY_ITEM)) {
      const entry = timelineEntry(item)
      const entryId = entry?.entry_id
      if (!entryId || item.dataset.xrevampEntry === entryId) continue
      const restId = entryId.match(/^tweet-(\d+)$/)?.[1]
      const record = restId && source ? source.get(tweetRecordId(restId)) : null
      if (restId && !record) continue // not in the store yet
      const retweeted = source && walk(source, record, 'legacy', 'retweeted_status_results', 'result')
      const quoted = source && walk(source, retweeted ?? record, 'quoted_tweet_results', 'result')
      const post = record && source ? {
        retweet: retweeted != null,
        quotedType: quoted?.__typename,
        quotedName: walk(source, quoted, 'core', 'user_results', 'result', 'core')?.screen_name,
      } : null
      // A module's own id says little: a promoted reply on a post page is "conversationthread-<id>", its item "…-promoted-tweet-…".
      const ids = [entryId, ...(entry?.content?.items ?? []).map((inner) => inner.entry_id)].join(' ')
      const { kinds, quoted: name } = kindsOf(ids, post)
      item.dataset.xrevampEntry = entryId
      item.dataset.xrevamp = kinds.join(' ')
      if (name) item.dataset.xrevampQuote = name
      else delete item.dataset.xrevampQuote
    }

    // X measures an entry when it mounts, so one that a switch hides or shows later keeps its old
    // space. Hand X the height it has now; a hidden one gets minus the gap, so it takes no gap either.
    const marked = document.querySelectorAll<HTMLElement>(`${ENTRY_ITEM}:is([data-xrevamp]:not([data-xrevamp=""]), [data-xrevamp-quote]), html.xrevamp-explore ${TIMELINE_ITEM}`)
    const lists = new Map<Element, Virtualizer | null>() // by <ul>: the page's list and the viewer's have their own
    for (const item of marked) {
      const ul = item.parentElement!
      if (!lists.has(ul)) lists.set(ul, findVirtualizer(item))
      const list = lists.get(ul)
      if (!list) continue
      const index = Number(item.dataset.index)
      const height = Math.round(item.getBoundingClientRect().height)
      const size = height || -(list.options.gap ?? 0)
      const known = list.measurementsCache[index]?.size
      if (known !== undefined && known !== size) list.resizeItem(index, size)
    }

    if (!classic) return
    if (/(^| \/ )X$/.test(document.title)) document.title = document.title.replace(/X$/, 'Twitter')
    const lang = pickLang(document.documentElement.lang)
    for (const element of document.querySelectorAll(WORDING)) {
      const whole = element.textContent?.trim() ?? ''
      if (element.matches(ALONE) && !(whole in WHOLE[lang]) && !WORDS[lang].some(([from]) => whole.replace(from, '') === '')) continue
      if (element.matches(COUNT) && !/^[\d.,]+\s*[KMB万萬]?\s+\S+$/.test(whole)) continue
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = classicWords(node.nodeValue ?? '', lang)
        if (text !== node.nodeValue) node.nodeValue = text
      }
    }
  })
}
