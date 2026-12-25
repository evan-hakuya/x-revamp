import { isSelfTestTab } from './page.ts'
import { isNewPostsControl } from './react.ts'
import type { Settings, Store } from './settings.ts'
import { findVirtualizer, nearEndOf, POST, timelineEntries, TIMELINE_ITEM } from './x.ts'

// The page's own window: with grants the userscript manager hands out a proxy, and a fetch set on
// the proxy is not the one X calls.
declare const unsafeWindow: Window | undefined

/**
 * Refresh keeps the timeline: X-Revamp keeps a copy of what X loaded for a home timeline. After a
 * page load X asks for that timeline anew as usual, but gets the copy in place of the answer
 * (ADR-0003). The posts of the answer wait: when X asks for newer posts from the copy's top
 * cursor, as it does by itself, they join X's answer, so X shows them behind its own
 * "Show 28 posts" line.
 */

type Switch = 'resumeForYou' | 'resumeFollowing' | 'resumeLists'
type Entry = { entry_id: string; sort_index?: string; content?: any }
/** The copy of one timeline. `shell` is X's first answer, whose entries are replaced on reuse. */
export type Saved = {
  shell: any
  entries: Entry[]
  top?: Entry | undefined
  bottom?: Entry | undefined
  pending?: { entries: Entry[]; top?: Entry | undefined } | undefined // newer posts behind X's pill
  savedAt: number
  scroll: number
  anchor?: { id: string; offset: number } | undefined // the post at the top of the window, and where
}

export const MAX_AGE = 12 * 60 * 60 * 1000
// Every post of the copy is on the page after a refresh, and the masonry keeps them all there:
// the page gets slow with a few hundred. After a refresh only the posts around the one the user
// was at come back; the ones far above were seen, the ones far below never were.
const MAX_ENTRIES = 200
const KEEP_ABOVE = 20
const KEEP_BELOW = 60

/** Which home timeline a request of X is for: For you, Following, or a pinned list. Following's name ends in "Query". */
export function timelineOf(op: string, variables: any): { key: string; toggle: Switch } | null {
  const name = op.replace(/Query$/, '')
  if (name === 'HomeLatestTimeline') return { key: 'following', toggle: 'resumeFollowing' }
  if (name !== 'HomeTimeline') return null
  return variables?.tag ? { key: `list:${variables.tag}`, toggle: 'resumeLists' } : { key: 'forYou', toggle: 'resumeForYou' }
}

/** The instructions of an answer: X nests them under the name of the timeline. */
export function instructionsOf(json: any, depth = 0): any[] | null {
  if (!json || typeof json !== 'object' || depth > 8) return null
  if (Array.isArray(json.instructions)) return json.instructions
  for (const value of Object.values(json)) {
    const found = instructionsOf(value, depth + 1)
    if (found) return found
  }
  return null
}

function parts(json: any) {
  const entries: Entry[] = []
  let top: Entry | undefined
  let bottom: Entry | undefined
  for (const instruction of instructionsOf(json) ?? []) {
    const list: Entry[] = instruction.entries ?? (instruction.entry ? [instruction.entry] : [])
    for (const entry of list) {
      const type = entry?.content?.cursor_type
      if (type === 'Top') top = entry
      else if (type === 'Bottom') bottom = entry
      else if (instruction.__typename === 'TimelineAddEntries' && typeof entry?.entry_id === 'string') entries.push(entry)
    }
  }
  return { entries, top, bottom }
}

const cursorOf = (entry?: Entry) => entry?.content?.value as string | undefined

/** How many posts a copy holds: a conversation counts each of its posts. */
export function postsIn(saved: Saved) {
  return saved.entries.reduce((sum, entry) => {
    if (entry.entry_id.startsWith('tweet-')) return sum + 1
    if (entry.entry_id.startsWith('home-conversation-')) return sum + (entry.content?.items?.length ?? 0)
    return sum
  }, 0)
}
const without = (entries: Entry[], known: Entry[]) => {
  const ids = new Set(known.map((entry) => entry.entry_id))
  return entries.filter((entry) => !ids.has(entry.entry_id))
}

export function fromFirst(json: any, now: number): Saved {
  return { shell: json, ...parts(json), savedAt: now, scroll: 0 }
}

/** Adds an answer of X to the copy, by the cursor X asked with. Returns whether the copy changed. */
export function addAnswer(saved: Saved, cursor: string | undefined, json: any, now: number) {
  const { entries, top, bottom } = parts(json)
  if (cursor && cursor === cursorOf(saved.bottom)) {
    if (saved.entries.length < MAX_ENTRIES) saved.entries.push(...without(entries, saved.entries))
    saved.bottom = bottom ?? saved.bottom
  } else if (cursor && cursor === cursorOf(saved.top)) {
    // Every post of the answer, also one the copy has: X moves such a post to the top.
    saved.pending = { entries, top }
  } else if (cursor && saved.pending && cursor === cursorOf(saved.pending.top)) {
    // X asks again from its last answer, as when the user comes back to the top: its pill then
    // counts the posts of both answers, and one click shows them all.
    saved.pending = { entries: [...entries, ...without(saved.pending.entries, entries)], top: top ?? saved.pending.top }
  } else return false
  saved.savedAt = now
  return true
}

/** The user opened X's pill: the newer posts are on the page now. */
export function commit(saved: Saved, now: number) {
  if (!saved.pending) return false
  saved.entries = [...saved.pending.entries, ...without(saved.entries, saved.pending.entries)]
  saved.top = saved.pending.top ?? saved.top
  saved.pending = undefined
  saved.savedAt = now
  return true
}

/** Keeps the posts around `id`, the post the user is at. Without it, the first posts. */
export function trimAround(saved: Saved, id: string | undefined) {
  const at = saved.entries.findIndex((entry) => entry.entry_id === `tweet-${id}` || JSON.stringify(entry.content ?? '').includes(`"${id}"`))
  const start = Math.max(0, at - KEEP_ABOVE)
  saved.entries = saved.entries.slice(start, Math.max(0, at) + KEEP_BELOW + 1)
}

/** The ids of the posts in an entry: a conversation has several. */
export const postIdsOf = (entry: Entry) =>
  [entry.entry_id, ...(entry.content?.items ?? []).map((item: any) => item?.entry_id)].flatMap((name) =>
    [...String(name).matchAll(/tweet-(\d+)/g)].map((match) => match[1]!),
  )

/** The copy as it is written: the posts after the last one the user saw are left out. */
export function seenOnly(saved: Saved, seen: Set<string>): Saved {
  let last = saved.entries.length - 1
  while (last >= 0 && !postIdsOf(saved.entries[last]!).some((id) => seen.has(id))) last--
  return last < 0 ? saved : { ...saved, entries: saved.entries.slice(0, last + 1) }
}

/** X's first answer again, with every post of the copy and the newest cursors. */
export function answerFrom(saved: Saved) {
  const json = structuredClone(saved.shell)
  const instructions = instructionsOf(json)
  if (!instructions) return null
  const entries = [saved.top, ...saved.entries, saved.bottom].filter(Boolean)
  const kept = instructions.filter((instruction) => !['TimelineAddEntries', 'TimelineShowAlert'].includes(instruction.__typename))
  instructions.splice(0, instructions.length, { __typename: 'TimelineAddEntries', entries }, ...kept)
  return JSON.stringify(json)
}

/** X's answer with newer posts, with `extra` posts added in front of its own. */
export function withNewer(json: any, extra: Entry[]) {
  const instructions = instructionsOf(json)
  if (!instructions) return json
  let add = instructions.find((instruction) => instruction.__typename === 'TimelineAddEntries')
  if (!add) instructions.push((add = { __typename: 'TimelineAddEntries', entries: [] }))
  add.entries.unshift(...without(extra, add.entries))
  return json
}

/** The posts of X's first answer that the copy does not have yet. */
export function newIn(saved: Saved, json: any) {
  return without(parts(json).entries, saved.entries)
}

/**
 * Takes the entries X's list already has out of an answer with older posts. X would move such a
 * post from its place to the list's end: every card below it in its lane moves up, and the page
 * jumps. The cursors stay. Returns whether the answer changed.
 */
export function dropKnown(json: any, known: { entry_id?: string }[]) {
  const ids = new Set(known.map((entry) => entry.entry_id))
  const again = new Set(parts(json).entries.filter((entry) => ids.has(entry.entry_id)))
  if (!again.size) return false
  for (const instruction of instructionsOf(json)!) {
    if (instruction.__typename === 'TimelineAddEntries') instruction.entries = instruction.entries.filter((entry: Entry) => !again.has(entry))
  }
  return true
}

// IndexedDB, because a copy of a timeline is far larger than localStorage allows.
const DB = 'xrevamp'
const STORE = 'timelines'
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function installResume(store: Store) {
  // The self-check keeps copies of its own, so it never touches the place the user is at.
  const account = (/twid=u%3D(\d+)/.exec(document.cookie)?.[1] ?? '') + (isSelfTestTab() ? '-selftest' : '')
  const copies = new Map<string, Saved>()
  const db = database()
  // Only this account's copies that have not expired are loaded.
  let loaded = false
  const loading = db
    .then(
      (base) =>
        new Promise<void>((resolve) => {
          const request = base.transaction(STORE).objectStore(STORE).openCursor()
          request.onsuccess = () => {
            const cursor = request.result
            if (!cursor) return resolve()
            const [owner, key] = String(cursor.key).split('|')
            // A copy made since the page loaded is newer than the stored one.
            if (owner === account && Date.now() - (cursor.value as Saved).savedAt < MAX_AGE && !copies.has(key!)) copies.set(key!, cursor.value)
            cursor.continue()
          }
          request.onerror = () => resolve()
        }),
    )
    .catch(() => undefined)
    .then(() => void (loaded = true))

  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  // The posts the user saw: at least half of one, or 40% of the window for a tall one, once the
  // page stopped moving. The copy keeps all posts in memory, so posts that load below and are
  // seen later still count; only what is written leaves the unseen ones out.
  const seen = new Set<string>()
  const save = (key: string) => {
    clearTimeout(timers.get(key))
    timers.set(key, setTimeout(() => {
      const saved = copies.get(key)
      void db.then((base) => {
        const objects = base.transaction(STORE, 'readwrite').objectStore(STORE)
        if (saved) objects.put(seenOnly(saved, seen), `${account}|${key}`)
      }).catch(() => undefined)
    }, 500))
  }
  const keysOf = (toggle: Switch) => [...copies.keys()].filter((key) => timelineToggle(key) === toggle)
  const on = (toggle: Switch) => store.get().enabled && store.get()[toggle as keyof Settings] === true

  // The timeline on screen, from the last request X made for one; unknown right after a tab switch.
  let active: string | null = null
  let restore: { top: number; anchor?: Saved['anchor']; until: number; jumped?: boolean } | undefined
  // The posts of the timeline, not the posts they quote. Hidden posts measure as 0 × 0: never those.
  const shown = (element: Element) => element.getBoundingClientRect().height > 0 && element.checkVisibility({ visibilityProperty: true })
  const posts = () => [...document.querySelectorAll(`main ul > li[data-index] ${POST}`)].filter((post) => !post.parentElement?.closest(POST) && shown(post))
  // X's list only draws the posts near the window: until the post is drawn, the scroll position stands in.
  const postLink = (id: string) => posts().find((post) => post.getAttribute('data-href')?.endsWith(`/status/${id}`))
  // Back to the post that was at the top of the window. The page grows and shrinks for a long
  // time while images load and X builds the feed again, so keep the post there until the user
  // moves the page; a minute at most.
  const keepPlace = () => {
    if (!restore) return
    if (location.pathname !== '/home' || Date.now() > restore.until) return void (restore = undefined)
    const link = restore.anchor && postLink(restore.anchor.id)
    if (!link && restore.anchor && !restore.jumped) {
      // X's list draws the post only near the window: ask the list to bring its entry there first.
      const item = document.querySelector(TIMELINE_ITEM)
      const id = restore.anchor.id
      const index = item ? timelineEntries(item).findIndex((entry) => entry.entry_id === `tweet-${id}` || postIdsOf(entry as Entry).includes(id)) : -1
      const list = index >= 0 && findVirtualizer(item!)
      if (list) {
        restore.jumped = true
        list.scrollToIndex(index, { align: 'start' })
      }
    }
    // After the jump the list keeps its own place until the post is drawn; then the post sets it.
    const top = link ? scrollY + link.getBoundingClientRect().top - restore.anchor!.offset : restore.jumped ? scrollY : restore.top
    if (document.documentElement.scrollHeight - innerHeight >= top && Math.abs(scrollY - top) > 2) scrollTo(0, top)
    requestAnimationFrame(keepPlace)
  }

  for (const type of ['wheel', 'keydown', 'pointerdown', 'touchstart']) addEventListener(type, () => void (restore = undefined), { passive: true })

  // The posts of X's first answer after a page load, by timeline, until X asks for newer posts.
  const waiting = new Map<string, Entry[]>()
  // The bottom cursors X was given: a request with one of them asks for older posts.
  const olderFrom = new Set<string | undefined>()
  // X asks for the next page when its list grew or comes near its end again. After a page with
  // nothing new neither happens, so the user's scrolling there asks, until X sends the request
  // (it ignores the call while the last one is still being taken in).
  let askOlder = false
  addEventListener('wheel', () => {
    if (!askOlder || location.pathname !== '/home' || document.documentElement.scrollHeight - innerHeight - scrollY > innerHeight * 1.75) return
    const item = document.querySelector(TIMELINE_ITEM)
    if (item) nearEndOf(item)?.()
  }, { passive: true })
  const fresh = (key: string) => {
    const saved = copies.get(key)
    return saved && Date.now() - saved.savedAt < MAX_AGE ? saved : undefined
  }

  // X's web app asks for timelines with fetch: a POST whose body holds the variables.
  const page = typeof unsafeWindow === 'object' ? unsafeWindow : window
  const nativeFetch = page.fetch
  page.fetch = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const url = input instanceof Request ? input.url : String(input)
    const op = /\/graphql\/[^/]+\/(\w+)/.exec(url)?.[1]
    if (!op || !timelineOf(op, null)) return nativeFetch.call(this, input, init)
    let variables: any = null
    try {
      const body = typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : ''
      variables = body ? JSON.parse(body).variables : JSON.parse(new URL(url, location.href).searchParams.get('variables') ?? 'null')
    } catch {}
    const timeline = timelineOf(op, variables)
    const resumes = !!timeline && on(timeline.toggle)
    const { enabled, masonryHome } = store.get()
    if (!timeline || !(resumes || (enabled && masonryHome))) return nativeFetch.call(this, input, init)
    const { key } = timeline
    if (resumes) active = key
    const first = variables?.requestContext === 'launch'
    const cursor = typeof variables?.cursor === 'string' ? variables.cursor : undefined
    if (olderFrom.has(cursor)) askOlder = false
    // X's first request can come before the stored copies are read, on a busy page: it waits for
    // them, or X gets its newest posts and the copy is lost.
    if (resumes && first && !loaded) await loading

    const response = await nativeFetch.call(this, input, init)
    let json: any
    try {
      if (response.status !== 200) return response
      json = await response.clone().json()
    } catch {
      return response
    }
    let text: string | null = null
    if (enabled && masonryHome && cursor && olderFrom.has(cursor)) {
      const item = document.querySelector(TIMELINE_ITEM)
      if (item && dropKnown(json, timelineEntries(item))) {
        text = JSON.stringify(json)
        // Not at once: a feed that ran dry gives many such pages in a row.
        if (!parts(json).entries.length) setTimeout(() => (askOlder = true), 2000)
      }
    }
    olderFrom.add(cursorOf(parts(json).bottom))
    const saved = resumes && first ? fresh(key) : undefined
    if (saved) {
      olderFrom.add(cursorOf(saved.bottom))
      // X gets the copy; the posts of its own answer wait for its next request for newer posts.
      waiting.set(key, newIn(saved, json))
      saved.pending = undefined
      if (saved.scroll > 0) {
        trimAround(saved, saved.anchor?.id)
        restore = { top: saved.scroll, anchor: saved.anchor, until: Date.now() + 60000 }
        requestAnimationFrame(keepPlace)
      }
      // The written copy held only posts the user saw.
      for (const entry of saved.entries) for (const id of postIdsOf(entry)) seen.add(id)
      text = answerFrom(saved)
    } else if (resumes) {
      if (cursor && waiting.get(key)?.length && cursor === cursorOf(copies.get(key)?.top)) {
        json = withNewer(json, waiting.get(key)!)
        waiting.delete(key)
        text = JSON.stringify(json)
      }
      const known = copies.get(key)
      if (first) copies.set(key, fromFirst(json, Date.now()))
      if (first || (known && addAnswer(known, cursor, json, Date.now()))) save(key)
    }
    return text === null ? response : new Response(text, { status: response.status, statusText: response.statusText, headers: response.headers })
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null
    // A tab without a new request shows a timeline that X kept in memory: which one is unknown.
    if (target?.closest('main [role="tab"]')) active = null
    // X's pill and its "Show 28 posts" line put the newer posts on the page.
    if (!isNewPostsControl(target)) return
    restore = undefined
    if (!active) return
    const saved = copies.get(active)
    if (saved) {
      saved.scroll = 0
      saved.anchor = undefined
      commit(saved, Date.now())
      save(active)
    }
  }, true)

  // Where the user is, once the page has stopped moving.
  let still: ReturnType<typeof setTimeout> | undefined
  const place = () => {
    if (restore || !active || location.pathname !== '/home') return
    const saved = copies.get(active)
    if (saved) {
      // The highest post that starts inside the window.
      let best: { id: string; offset: number } | undefined
      for (const post of posts()) {
        const box = post.getBoundingClientRect()
        const offset = box.top
        const id = post.getAttribute('data-href')?.match(/\/status\/(\d+)/)?.[1]
        if (id && Math.min(box.bottom, innerHeight) - Math.max(box.top, 0) >= Math.min(box.height / 2, innerHeight * 0.4)) seen.add(id)
        if (id && offset >= 0 && offset < innerHeight && (!best || offset < best.offset)) best = { id, offset }
      }
      // No post drawn yet, as right after a page load: the place is unknown, keep the old one.
      if (!best) return
      saved.scroll = scrollY
      saved.anchor = best
      if (saved.entries.length > MAX_ENTRIES / 2) trimAround(saved, best.id)
      save(active)
    }
  }
  addEventListener('scroll', () => {
    clearTimeout(still)
    still = setTimeout(place, 300)
  }, { passive: true })

  const remove = (key: string) => {
    clearTimeout(timers.get(key))
    copies.delete(key)
    return db
      .then((base) => new Promise<void>((resolve) => {
        const transaction = base.transaction(STORE, 'readwrite')
        transaction.objectStore(STORE).delete(`${account}|${key}`)
        transaction.oncomplete = transaction.onerror = () => resolve()
      }))
      .catch(() => undefined)
  }
  // The copies a reload of this page would show: the timeline on screen, or every switched-on one
  // when that is unknown (right after a tab switch).
  const here = () => {
    if (location.pathname !== '/home') return []
    return (active ? [active] : [...copies.keys()]).filter((key) => on(timelineToggle(key)))
  }

  return {
    /** The posts kept for one switch; the pinned lists together. */
    count: (toggle: Switch) => keysOf(toggle).reduce((sum, key) => sum + postsIn(copies.get(key)!), 0),
    clear(toggle: Switch) {
      for (const key of keysOf(toggle)) void remove(key)
    },
    /** Whether a reload of this page shows a kept copy instead of X's newest posts. */
    keepsHere: () => location.pathname === '/home' && (active ? on(timelineToggle(active)) : RESUME_SWITCHES.some(on)),
    /** Forgets the copies that a reload of this page would show. */
    clearHere: () => Promise.all(here().map(remove)),
  }
}

export type ResumeSwitch = Switch
const RESUME_SWITCHES: Switch[] = ['resumeForYou', 'resumeFollowing', 'resumeLists']
const timelineToggle = (key: string): Switch =>
  key === 'forYou' ? 'resumeForYou' : key === 'following' ? 'resumeFollowing' : 'resumeLists'
