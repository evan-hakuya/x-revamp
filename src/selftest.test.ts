import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverage, merge, runChecks } from './selftest.ts'
import { createStore, defaults } from './settings.ts'

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data }
}

test('a switch is checked off and on whatever the user set, and set back without saving', async () => {
  const storage = memory()
  const store = createStore(storage)
  store.set('hideGrokNav', false)
  const saved = storage.data.get('xrevamp:settings')
  const seen: boolean[] = []
  const results = await runChecks([
    { name: 'mark', run: () => null },
    { name: 'gone', run: () => 'not found: x' },
    { name: 'elsewhere', when: (path) => path === '/explore', run: () => 'never runs' },
    { name: 'grok', switch: 'hideGrokNav', run: () => (seen.push(store.get().hideGrokNav), null) },
    { name: 'broken', switch: 'hideViews', run: (on) => (on ? 'still shown' : null) },
    { name: 'absent', switch: 'hideLikeButton', run: () => 'skip' },
    { name: 'half', switch: 'hideShareButton', run: (on) => (on ? null : 'skip: hidden here by something else') },
    { name: 'throws', run: () => { throw new Error('boom') } },
  ], store, '/home')
  assert.deepEqual(seen, [false, true])
  assert.equal(store.get().hideGrokNav, false, 'set back')
  assert.equal(storage.data.get('xrevamp:settings'), saved, 'never saved')
  const by = Object.fromEntries(results.map((r) => [r.name, r]))
  assert.equal(by.mark!.result, 'pass')
  assert.equal(by.gone!.result, 'fail')
  assert.equal(by.elsewhere!.result, 'skip')
  assert.equal(by.grok!.result, 'pass')
  assert.equal(by.broken!.result, 'fail')
  assert.equal(by.broken!.note, 'on: still shown')
  assert.equal(by.absent!.result, 'skip')
  assert.deepEqual(by.half, { name: 'half', result: 'skip', note: 'hidden here by something else' })
  assert.match(by.throws!.note, /boom/)
})

test('names the switches that nothing covers', () => {
  const row = coverage([{ name: 'grok', switch: 'hideGrokNav', run: () => null }, { name: 'pin', covers: 'articleTocPinned', run: () => null }], ['downloadExternal'])
  assert.equal(row.result, 'fail')
  assert.doesNotMatch(row.note, /hideGrokNav|articleTocPinned|downloadExternal/)
  assert.match(row.note, /birdLogo/)
  const rest = Object.keys(defaults).filter((key) => typeof defaults[key as keyof typeof defaults] === 'boolean')
  assert.equal(coverage([], rest as never).result, 'pass')
})

test('one row per check over several pages: a failure counts, then a pass, then the reasons to skip', () => {
  const row = (name: string, result: 'pass' | 'fail' | 'skip', note = '') => ({ name, result, note })
  assert.deepEqual(
    merge([row('a', 'skip', 'x'), row('a', 'pass'), row('a', 'skip'), row('b', 'pass'), row('b', 'fail', 'home'), row('b', 'pass'), row('c', 'skip'), row('c', 'skip', 'y')]),
    [row('a', 'pass'), row('b', 'fail', 'home'), row('c', 'skip', 'y')],
  )
})
