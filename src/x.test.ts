import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityMedia } from './media-preview.ts'
import { findList, findRouter, findVirtualizer, readPost, resolve, type Source, tweetRecordId } from './x.ts'
import fixture from './x-web.fixture.json' with { type: 'json' }

const records = fixture.records as Record<string, Record<string, unknown>>
const source: Source = { get: (id) => records[id] }
const restId = (key: keyof typeof fixture.tweets) => records[fixture.tweets[key]].rest_id as string

test('finds a post by its rest_id', () => {
  for (const key of ['quote', 'text', 'photos'] as const) assert.equal(tweetRecordId(restId(key)), fixture.tweets[key])
})

test('reads author, text and photos', () => {
  const post = readPost(source, restId('photos'))!
  assert.equal(post.id, restId('photos'))
  assert.match(post.screenName, /^\w+$/)
  assert.equal(post.text, 'full_text of the post')
  assert.equal(post.media.length, 2)
  assert.deepEqual(post.media.map((m) => entityMedia(m)?.kind), ['photo', 'photo'])
})

test('reads a long post and its quoted video', () => {
  const post = readPost(source, restId('quote'))!
  assert.equal(post.text, 'text of the post')
  assert.equal(post.quoted, restId('text'))
  const video = entityMedia(readPost(source, post.quoted!)!.media[0])!
  assert.equal(video.kind, 'video')
  assert.match(video.url, /^https:\/\/video\.twimg\.com\/.+\.mp4/)
})

test('returns null for a post it does not have, and skips resolver records', () => {
  assert.equal(readPost(source, '1'), null)
  const big = { get: (id: string) => (id === 'a' ? { '$r:x': { huge: true }, __RELAY_RESOLVER__: {}, b: { __ref: 'a' } } : null) }
  assert.deepEqual(Object.keys(resolve(big, 'a', 1)), ['b'])
})

test('finds the virtualizer in the hooks of a component above a timeline item', () => {
  const virtualizer = { options: {}, measurementsCache: [], setOptions() {}, getVirtualItems() {} }
  const hooks = { memoizedState: 1, next: { memoizedState: { current: null }, next: { memoizedState: virtualizer, next: null } } }
  const list = { memoizedState: hooks, return: null }
  const item = { '__reactFiber$x': { memoizedState: null, return: { memoizedState: null, return: list } } }
  assert.equal(findVirtualizer(item as unknown as Element), virtualizer)
  assert.equal(findVirtualizer({} as Element), null)
  const inProps = { '__reactFiber$x': { memoizedState: null, memoizedProps: {}, return: { memoizedState: null, memoizedProps: { virtualizer }, return: null } } }
  assert.equal(findVirtualizer(inProps as unknown as Element), virtualizer)
})

test('finds the current props of the single-column list above a timeline item', () => {
  const props = (items: string[]) => ({ items, getItemKey: (item: string) => item, estimateSize: () => 100 })
  const old = props(['a']), current = props(['a', 'b'])
  const list = { memoizedProps: old, alternate: { memoizedProps: current }, return: null }
  const item = { dataset: { key: 'b' }, '__reactFiber$x': { memoizedProps: {}, return: { memoizedProps: {}, return: list } } }
  assert.equal(findList(item as unknown as HTMLElement), current)
  assert.equal(findList({ dataset: {} } as HTMLElement), null)
})

test('finds the router near the root only when it can navigate', () => {
  const router = { navigate() {}, history: { push() {} } }
  const tree = { child: { memoizedProps: {}, sibling: { memoizedProps: { router }, child: null }, child: null } }
  assert.equal(findRouter({ '__reactContainer$x': tree } as unknown as Node), router)
  const broken = { child: { memoizedProps: { router: { navigate() {} } } } }
  assert.equal(findRouter({ '__reactContainer$x': broken } as unknown as Node), null)
})
