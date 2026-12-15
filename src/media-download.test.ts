import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildZip, contextFromPermalink, formatDownloadName, guessExt, origPhotoUrl, wheelAxis, zoomAt, MAX_SCALE } from './media-download.ts'

test('a wheel gesture keeps what its first event chose', () => {
  const swipe = { axis: wheelAxis(undefined, { deltaX: -30, deltaY: 4, ctrlKey: false }, 0), at: 0 }
  assert.equal(swipe.axis, 'pan')
  assert.equal(wheelAxis(swipe, { deltaX: -1, deltaY: 6, ctrlKey: false }, 120), 'pan') // momentum drifting up
  assert.equal(wheelAxis(swipe, { deltaX: 0, deltaY: 6, ctrlKey: false }, 500), 'zoom') // a new gesture
  assert.equal(wheelAxis(swipe, { deltaX: 0, deltaY: 6, ctrlKey: true }, 120), 'zoom') // a pinch
})

test('zoomAt keeps the point under the pointer in place', () => {
  const view = zoomAt({ x: 0, y: 0, scale: 1 }, 2, { x: 100, y: -50 })
  assert.deepEqual(view, { x: -100, y: 50, scale: 2 })
  // The point 100,-50 maps to centre + view + scale * local; local was 100,-50 and stays so.
  assert.equal(view.x + view.scale * 100, 100)
  assert.equal(zoomAt(view, 0.5, { x: 0, y: 0 }).scale, 1)
  assert.deepEqual(zoomAt(view, 0.5, { x: 0, y: 0 }), { x: 0, y: 0, scale: 1 }) // the fit size is centred
  assert.equal(zoomAt({ x: 0, y: 0, scale: 6 }, 4, { x: 0, y: 0 }).scale, MAX_SCALE)
})

test('origPhotoUrl upgrades twimg photos to name=orig', () => {
  assert.equal(
    origPhotoUrl('https://pbs.twimg.com/media/AbCdEf.jpg'),
    'https://pbs.twimg.com/media/AbCdEf?format=jpg&name=orig',
  )
  assert.equal(
    origPhotoUrl('https://pbs.twimg.com/media/AbCdEf?format=png&name=large'),
    'https://pbs.twimg.com/media/AbCdEf?format=png&name=orig',
  )
  assert.equal(
    origPhotoUrl('https://video.twimg.com/ext_tw_video/1/pu/vid/a.mp4'),
    'https://video.twimg.com/ext_tw_video/1/pu/vid/a.mp4',
  )
})

test('formatDownloadName renders placeholders and strips empty separators', () => {
  const ctx = { authorID: 'alice', tweetID: '12345', date: new Date(2026, 11, 7, 9, 5, 3) }
  assert.equal(formatDownloadName('{{authorID}}-{{tweetID}}-{{index}}', ctx, 2, 'jpg'), 'alice-12345-2.jpg')
  assert.equal(formatDownloadName('{{authorID}}-{{tweetID}}-{{index}}', ctx, undefined, 'zip'), 'alice-12345.zip')
  assert.equal(formatDownloadName('{{yyyy}}{{mm}}{{dd}}_{{authorID}}_{{tweetID}}', ctx, 1, 'mp4'), '20261207_alice_12345.mp4')
  assert.equal(formatDownloadName('{{authorID}}-{{tweetID}}-{{index}}', { authorID: '_FORAB', tweetID: '123' }, 1, 'jpg'), '_FORAB-123-1.jpg')
})

test('contextFromPermalink and guessExt parse X metadata', () => {
  assert.deepEqual(contextFromPermalink('/bob/status/999/photo/1'), { authorID: 'bob', tweetID: '999', date: undefined })
  assert.equal(guessExt('https://pbs.twimg.com/media/X?format=webp&name=orig', 'photo'), 'webp')
  assert.equal(guessExt('https://video.twimg.com/v.mp4?tag=12', 'video', 'video/mp4'), 'mp4')
})

test('buildZip produces valid STORE zip headers and central directory', () => {
  const zip = buildZip([
    { name: 'a.txt', data: new TextEncoder().encode('hello') },
    { name: 'b.txt', data: new TextEncoder().encode('world') },
  ])
  const view = new DataView(zip.buffer)
  assert.equal(view.getUint32(0, true), 0x04034b50) // local file header
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50) // EOCD
  assert.equal(view.getUint16(zip.length - 12, true), 2) // total entries
})
