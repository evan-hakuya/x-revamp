import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, keyOf, showKey, type Card } from './debuglog.ts'

const card = (top: number, h = 300, lane = '0', marks = ''): Card => ({ h, top, lane, marks })

test('reports what happened to the cards on screen, and entries X took out', () => {
  const before = new Map([['a', card(100)], ['b', card(200, 300, '1')], ['c', card(400)], ['d', card(2000)], ['e', card(500)]])
  const after = new Map([['a', card(100, 0, '0', 'retweet')], ['b', card(200, 300, '0')], ['d', card(2000, 0)]])
  const events = compare(before, after, ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd'], 1000)
  assert.deepEqual(events.map(([type]) => type), ['removed', 'hidden', 'lane', 'unmount'])
  assert.deepEqual(events[0]![1], { ids: ['e'], count: 1, items: 4 })
  assert.deepEqual(events[1]![1], { id: 'a', top: 100, lane: '0', marks: 'retweet' })
  // d was below the window, and e left with its entry: neither is reported as a card.
})

test('nothing to report when nothing changed', () => {
  const cards = new Map([['a', card(100)]])
  assert.deepEqual(compare(cards, new Map(cards), ['a'], ['a'], 1000), [])
})

test('reports entries X put in between, not the next page at the end', () => {
  const none = new Map<string, Card>()
  assert.deepEqual(compare(none, none, ['a', 'b'], ['a', 'x', 'b', 'c'], 1000), [['added', { ids: ['x'], count: 1, at: 1, items: 4 }]])
  assert.deepEqual(compare(none, none, ['a'], ['a', 'b'], 1000), [])
  assert.deepEqual(compare(none, none, [], ['a', 'b'], 1000), [])
})

test('a mark key is kept by its place and shown as the platform writes it', () => {
  const combo = keyOf({ ctrlKey: false, altKey: true, shiftKey: true, metaKey: false, code: 'KeyM' })
  assert.equal(combo, 'Alt+Shift+KeyM')
  assert.equal(showKey(combo, true), '⌥⇧M')
  assert.equal(showKey(combo, false), 'Alt+Shift+M')
  assert.equal(showKey('Ctrl+Meta+Digit1', true), '⌃⌘1')
})
