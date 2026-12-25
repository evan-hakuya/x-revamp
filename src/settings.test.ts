import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore, defaults, GROUPS } from './settings.ts'

function fakeStorage(initial?: string) {
  const data = new Map<string, string>()
  if (initial !== undefined) data.set('xrevamp:settings', initial)
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

test('uses defaults when nothing is stored', () => {
  assert.deepEqual(createStore(fakeStorage()).get(), defaults)
})

test('ignores corrupt data, unknown keys and wrong types', () => {
  assert.deepEqual(createStore(fakeStorage('{not json')).get(), defaults)
  assert.deepEqual(createStore(fakeStorage('null')).get(), defaults)
  assert.deepEqual(createStore(fakeStorage('{"enabled":"no","other":1}')).get(), defaults)
})

test('takes the settings over from xnote, once', () => {
  const storage = fakeStorage()
  storage.setItem('xnote:settings', '{"cardGap":20,"hideXnoteNav":true}')
  assert.equal(createStore(storage).get().cardGap, 20)
  assert.equal(createStore(storage).get().hideXRevampNav, true)
  storage.setItem('xnote:settings', '{"cardGap":30}')
  assert.equal(createStore(storage).get().cardGap, 20)
})

test('persists a change and notifies listeners', () => {
  const storage = fakeStorage()
  const store = createStore(storage)
  const seen: boolean[] = []
  store.subscribe((values) => seen.push(values.enabled))
  store.set('enabled', false)
  assert.deepEqual(seen, [true, false])
  assert.equal(createStore(storage).get().enabled, false)
})

test('imports exported settings and rejects anything else', () => {
  const storage = fakeStorage()
  const store = createStore(storage)
  store.set('cardGap', 20)
  const seen: number[] = []
  store.subscribe((values) => seen.push(values.cardGap))
  // Known keys of the right type are taken; a missing key goes back to its default.
  assert.equal(store.load('{"enabled":false,"cardMinWidth":300,"other":1,"cardGap":"x"}'), 2)
  assert.equal(store.get().enabled, false)
  assert.equal(store.get().cardMinWidth, 300)
  assert.equal(store.get().cardGap, defaults.cardGap)
  assert.deepEqual(seen, [20, defaults.cardGap])
  assert.equal(createStore(storage).get().cardMinWidth, 300)
  for (const bad of ['{not json', 'null', '[]', '{"other":1}']) assert.throws(() => store.load(bad))
  assert.equal(store.get().cardMinWidth, 300) // unchanged after a rejected import
})

test('a switch that became several passes its old value on, once', () => {
  const storage = fakeStorage('{"hideGrok":true,"hideUpsells":false,"hideExplore":false,"hideSidebarContent":false}')
  const store = createStore(storage)
  assert.ok(GROUPS.hideGrok.every((key) => store.get()[key]))
  assert.ok(GROUPS.hideUpsells.every((key) => !store.get()[key]))
  assert.equal(store.get().hideExploreTrends, false)
  assert.equal(store.get().hideSideFooter, false)
  store.set('hideGrokNav', false)
  assert.equal(createStore(storage).get().hideGrokNav, false)
  assert.equal(createStore(storage).get().hideGrokDock, true)
  // A choice already made for one part stays.
  assert.equal(createStore(fakeStorage('{"hideGrok":true,"hideGrokNav":false}')).get().hideGrokNav, false)
})
