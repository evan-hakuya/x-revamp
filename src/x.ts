// Everything X-Revamp knows about X's new web front end (x-web) lives here: the page marks and how
// to read posts from its Relay store. docs/x-web.md lists where each one was found; ADR-0004 says why.
import { fibers } from './react.ts'

// The page
// The side navigation: the nav with Home in it, not the sidebar's footer.
export const NAV = 'nav:has(> a[href="/home"])'
/** The navigation's sticky rail, which sets --x-sidebar-expanded (0 narrow, 1 wide) for all in it. */
export const RAIL = 'div:has(> div > nav > a[href="/home"])'
export const MORE = `${NAV} > button[aria-haspopup="menu"]`
export const COMPOSE = '#sidebar-compose-post'
export const DOCK = '[data-slot="xds-dock"]'
export const SEARCH_INPUT = '[data-testid="SearchBox_Search_Input"]'
/** The right sidebar, beside <main>: the search box, then its sections. */
export const SIDEBAR = ':has(> main) > aside'
/** The banner of a profile or a list, 3:1 of its width. A list's has no mark but X's utility class. */
export const BANNER = 'main :is(a[href$="/header_photo"] > div, [class~="aspect-3/1"]:not(ul *))'
export const icon = (name: string) => `svg[data-icon="${name}"]`

// Posts
// X's newer builds mark it an article, the older ones a link; both are served for now.
export const POST = ':is([role="link"], [role="article"])[data-href*="/status/"]'
/** A post that a post quotes. A long-form article embeds posts too, and those are not quotes. */
export const QUOTE = `${POST} ${POST}:not([data-article-part] *)`
/** The post that a post page is about. */
export const FOCAL = 'main [tabindex="-1"][data-navigation-stop] > article'
// The page's title bar, which sticks to the top.
export const PAGE_HEADER = 'main [data-top-chrome]'
/** X's centred page box: the navigation column, then a grid of <main> and the sidebar. */
export const PAGE = 'body > div:has(> div > div > main)'
export type Action = 'reply' | 'retweet' | 'like' | 'bookmark' | 'share' | 'media'
export const action = (name: Action) => `[data-engagement-action="${name}"]`
export const VIEWS = 'a[href$="/analytics"]'
export const ACTIONS = '[role="group"]:has([data-engagement-action="like"])'
/** A photo or a video of a post: a photo links to the viewer; a video has no mark but its box. */
export const MEDIA_TILE = 'a[href*="/photo/"][data-engagement-action="media"], div:has(> video)'

/** A long-form article in a post: cover, title, byline and body, in their parent. */
export function articleOf(post: Element) {
  return post.querySelector('[data-article-part="body"]')?.parentElement ?? null
}

// Inside `post` and not inside a post that it quotes or that its article embeds.
const ownPart = (post: Element, part: Element) => {
  const owner = part.closest(POST)
  return (owner === post || !owner || !post.contains(owner)) && !(part.closest('[data-article-part]') && !post.matches('[data-article-part] *'))
}

/** The text of a post, not of a post it quotes. The name is a `dir="auto"` too, inside the link to the profile. */
export function postText(post: Element) {
  return [...post.querySelectorAll<HTMLElement>('div[dir="auto"]')].find((text) => !text.closest('a') && ownPart(post, text)) ?? null
}

/** The row of buttons of a post itself. */
export function postActions(post: Element) {
  return [...post.querySelectorAll(ACTIONS)].find((row) => ownPart(post, row)) ?? null
}

// Menus
export const MENU_TRIGGER = '[data-slot="xds-menu-trigger"][aria-haspopup="menu"]'
export const MENU = '[role="menu"][data-slot="xds-menu-content"]'
export const MENU_ITEM = '[role="menuitem"][data-slot="xds-menu-item"]'

/** The ··· button of the post whose menu `menu` is: the menu names its trigger. Repost and Share, in the row of buttons, open menus too. */
export function menuTrigger(menu: Element) {
  const id = menu.getAttribute('aria-labelledby')
  const trigger = id ? document.getElementById(id) : null
  return trigger?.matches(MENU_TRIGGER) && menuPost(trigger) && !trigger.closest(ACTIONS) ? trigger : null
}

/** The post a ··· button belongs to. The post of a post page has no mark of its own. */
export const menuPost = (trigger: Element) => trigger.closest<HTMLElement>(`${POST}, ${FOCAL}`)

// The timeline
export const TIMELINE_ITEM = 'main ul > li[data-index]'
export const TIMELINE = 'main ul:has(> li[data-index])'
/** An entry of any of X's post lists: the page's, and the one beside a photo in the media viewer. */
export const ENTRY_ITEM = ':is(main, [data-slot="xds-modal-scroller"]) ul > li[data-index]'

/**
 * X's group of the videos of a feed (private, checked). It plays by itself the video nearest the
 * window's middle out of those at least `threshold` percent in view; X reports each video's share
 * in view with `updateVisibility`.
 */
export type VideoGroup = { updateVisibility(id: string, percent: number, rect?: unknown): void }
/** A video's entry in its group: the group, the id X registered it by, and the box it measures. */
export type GroupVideo = { group: VideoGroup; id: string; box: Element; threshold: number }

/**
 * The component above a video that reads the group from context registers it as `video-` plus
 * its first hook (React's useId), with the element of its second hook (a ref) as the box.
 */
export function groupVideo(video: Element): GroupVideo | null {
  let node: Element | null = video
  while (node && !Object.keys(node).some((name) => name.startsWith('__reactFiber$'))) node = node.parentElement
  for (const fiber of node ? fibers(node).slice(0, 20) : []) {
    for (let context = fiber.dependencies?.firstContext; context; context = context.next) {
      const { registry: group, visibilityThreshold: threshold } = context.memoizedValue ?? {}
      if (typeof group?.updateVisibility !== 'function') continue
      const id = fiber.memoizedState?.memoizedState
      const box = fiber.memoizedState?.next?.memoizedState?.current
      return typeof id === 'string' && box instanceof Element && typeof threshold === 'number' ? { group, id: `video-${id}`, box, threshold } : null
    }
  }
  return null
}
/** X's media viewer: the modal with the post's buttons in a bar of the dark theme, under the media. */
export const MEDIA_VIEWER = '[role="dialog"][data-slot="xds-modal-surface"]:has([data-theme="dark"] [data-engagement-action])'
/** The media pane of the viewer: around the slides, with a status line for screen readers in both. */
export function viewerPane(viewer: Element) {
  return viewer.querySelector('span[aria-live="polite"]')?.parentElement?.parentElement as HTMLElement | null ?? null
}
/** The photo or video on show: the slide that X does not hide. */
export const VIEWER_MEDIA = ':scope > * > * > [tabindex="-1"]:not([aria-hidden="true"]) :is(img, video)'

/** X's router (TanStack Router), from the props of a component near the root (private, checked). */
export type Router = { navigate(options: { to: string; search?: (prev: object) => object; mask?: { to: string }; resetScroll?: boolean; replace?: boolean }): Promise<void>; history: { push(path: string): void } }
export function findRouter(root: Node = document): Router | null {
  const key = Object.keys(root).find((name) => name.startsWith('__reactContainer$'))
  const queue = key ? [(root as any)[key]] : []
  for (let i = 0; i < queue.length && i < 200; i++) {
    const fiber = queue[i]
    const router = fiber.memoizedProps?.router
    if (typeof router?.navigate === 'function' && typeof router.history?.push === 'function') return router as Router
    if (fiber.child) queue.push(fiber.child)
    if (fiber.sibling) queue.push(fiber.sibling)
  }
  return null
}

/** The TanStack Virtual instance behind a timeline (private, checked). */
export type Virtualizer = {
  options: { lanes?: number; gap?: number; onChange?: (instance: Virtualizer, sync: boolean) => void; [name: string]: unknown }
  setOptions(options: Virtualizer['options']): void
  scrollToIndex(index: number, options?: { align?: 'start' | 'center' | 'end' | 'auto' }): void
  measurementsCache: ({ lane: number; size: number; start: number; key?: unknown } | undefined)[]
  laneAssignments?: Map<number, number>
  itemSizeCache?: Map<unknown, number>
  itemSizeCacheVersion?: number
  getTotalSize?(): number
  resizeItem(index: number, size: number): void
  notify?(sync: boolean): void
  getScrollOffset(): number
  scrollDirection?: 'forward' | 'backward' | null
  /** X moves the page by a card's change of height when this says so; X's own rule when unset. */
  shouldAdjustScrollPositionOnItemSizeChange?: (card: NonNullable<Virtualizer['measurementsCache'][number]>, delta: number, instance: Virtualizer) => boolean
}

/**
 * Passes the options of every Virtualizer made from now on through `transform`, from its
 * constructor on, before it lays anything out. The class assigns `this.options`, so an accessor
 * on its prototype sees that; instances made before keep their own property.
 */
export function interceptOptions(v: Virtualizer, transform: (options: Virtualizer['options']) => Virtualizer['options']) {
  const proto = Object.getPrototypeOf(v)
  if (!proto || Object.getOwnPropertyDescriptor(proto, 'options')) return
  Object.defineProperty(proto, 'options', {
    configurable: true,
    get() { return this.xrevampOptions },
    set(options) { this.xrevampOptions = transform(options) },
  })
}

/** The Virtualizer of the list an item is in: a prop (since 2026-12-17) or hook state a few components up. */
export function findVirtualizer(item: Element): Virtualizer | null {
  const isVirtualizer = (state: any) => typeof state?.setOptions === 'function' && typeof state.getVirtualItems === 'function' &&
    Array.isArray(state.measurementsCache) && state.options
  for (const fiber of fibers(item).slice(0, 20)) {
    if (isVirtualizer(fiber.memoizedProps?.virtualizer)) return fiber.memoizedProps.virtualizer
    for (let hook = fiber.memoizedState, i = 0; hook && typeof hook === 'object' && i < 200; hook = hook.next, i++) {
      if (isVirtualizer(hook.memoizedState)) return hook.memoizedState
    }
  }
  return null
}

/** The props of X's single-column list component (private, checked), served on 2026-12-16 instead of TanStack's. */
export type ListProps = {
  items: unknown[]
  getItemKey(item: unknown, index: number): unknown
  estimateSize(item: unknown, index: number): number
  overscan?: { idle?: number; raised?: { idle?: number } }
}

/**
 * The single-column list an item is in: the component a few levels up whose props have its items.
 * React keeps two copies of a component (fiber and alternate); the current one has the item's key.
 */
export function findList(item: HTMLElement): ListProps | null {
  const isList = (props: any) => Array.isArray(props?.items) && typeof props.getItemKey === 'function' && typeof props.estimateSize === 'function'
  const fiber = fibers(item).slice(0, 20).find((f) => isList(f.memoizedProps))
  if (!fiber) return null
  const has = (props: ListProps) => props.items.some((entry, i) => String(props.getItemKey(entry, i)) === item.dataset.key)
  return [fiber.memoizedProps, fiber.alternate?.memoizedProps].find((props) => isList(props) && has(props)) ?? fiber.memoizedProps
}

/** Records of X's Relay store, by id. `__ref` / `__refs` point at other records. */
export type Source = { get(id: string): Record<string, unknown> | null | undefined }

/** The store's records, from the Relay environment that X hands down from its root (private, checked). */
export function relaySource(root: Node = document): Source | null {
  const key = Object.keys(root).find((name) => name.startsWith('__reactContainer$'))
  let fiber = key ? (root as any)[key] : null
  for (let i = 0; fiber && i < 50; i++, fiber = fiber.child) {
    const store = fiber.memoizedProps?.environment?.getStore?.()
    if (typeof store?.getSource === 'function') return store.getSource()
  }
  return null
}

/** A record with its links followed, `depth` levels down. Resolver records are skipped: they are huge. */
export function resolve(source: Source, id: string, depth = 8): any {
  const record = source.get(id)
  if (!record || depth < 0) return null
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('$r:') || key === '__RELAY_RESOLVER__') continue
    const link = value as { __ref?: string; __refs?: string[] } | null
    out[key] = typeof link?.__ref === 'string' ? resolve(source, link.__ref, depth - 1)
      : Array.isArray(link?.__refs) ? link.__refs.map((ref) => resolve(source, ref, depth - 1))
      : value
  }
  return out
}

/** Relay's id of a post: base64 of "Tweet:<rest_id>". */
export const tweetRecordId = (restId: string) => btoa(`Tweet:${restId}`)

/** Follows `path` from a record through its links, one record at a time: cheaper than `resolve`. */
export function walk(source: Source, record: any, ...path: string[]): any {
  for (const key of path) {
    const value = record?.[key]
    record = typeof value?.__ref === 'string' ? source.get(value.__ref) : value
  }
  return record ?? null
}

export type Post = { id: string; screenName: string; name: string; text: string; media: any[]; quoted: string | null; createdAt?: Date }

/** A post as X-Revamp needs it, or null when the store does not have it. */
export function readPost(source: Source, restId: string): Post | null {
  const tweet = resolve(source, tweetRecordId(restId))
  if (tweet?.__typename !== 'Tweet') return null
  const user = tweet.core?.user_results?.result?.core
  const media = tweet.media_entities2 ?? tweet.legacy?.entities?.media ?? []
  return {
    id: tweet.rest_id,
    screenName: user?.screen_name ?? '',
    name: user?.name ?? '',
    text: tweet.note_tweet?.note_tweet_results?.result?.text ?? tweet.details?.full_text ?? '',
    media: media.filter(Boolean), // ApiMediaEntity, the old API's shape: entityMedia reads it
    quoted: tweet.quoted_tweet_results?.rest_id ?? null,
    createdAt: typeof tweet.details?.created_at_ms === 'number' ? new Date(tweet.details.created_at_ms) : undefined,
  }
}

/** The rest_id of the post an element is in, from its link, or from the address for the post of a post page. */
export function postId(element: Element) {
  const post = element.closest(POST)
  const path = post ? post.getAttribute('data-href') : element.closest(FOCAL) && location.pathname
  return path?.match(/\/status\/(\d+)/)?.[1] ?? null
}

/** The timeline entry behind a list item: X's `item` prop, one fiber up. */
export function timelineEntry(li: Element): { entry_id?: string; content?: { __typename?: string; items?: { entry_id?: string }[] } } | null {
  return fibers(li).map((fiber) => fiber.memoizedProps?.item).find((item) => typeof item?.entry_id === 'string') ?? null
}

/** Every entry of the list an item is in, drawn or not: the `items` prop of the list a few components up. */
export function timelineEntries(li: Element): { entry_id?: string }[] {
  return fibers(li).map((fiber) => fiber.memoizedProps?.items).find(Array.isArray) ?? []
}

/** What X's list calls near its end, to get the next page. */
export function nearEndOf(li: Element): (() => void) | undefined {
  return fibers(li).map((fiber) => fiber.memoizedProps?.onNearEnd).find((call) => typeof call === 'function')
}

/**
 * Opens X's media viewer above the current page, as X's own links do: the page stays, with the
 * viewer in its "@modal" search field, and the address bar shows the viewer's path (a route mask).
 */
export function openViewer(router: Router, path: string) {
  // Inside a viewer the address bar shows the mask; the page below is in the history state.
  const below = (history.state as { __tempLocation?: { pathname?: string } } | null)?.__tempLocation?.pathname ?? location.pathname
  return router.navigate({ to: below, search: (prev) => ({ ...prev, '@modal': path }), mask: { to: path }, resetScroll: false })
}
