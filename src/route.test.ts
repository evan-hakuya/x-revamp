import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedKind, isArticlePage, isMediaLayer, pagePath } from './route.ts'

test('finds the page below a window of X that has its own address', () => {
  const above = { __tempLocation: { pathname: '/home' } }
  assert.equal(pagePath('/i/lists/add_member', above), '/home')
  assert.equal(pagePath('/i/history', null), '/i/history')
  assert.equal(pagePath('/evan_hakuya/status/123/photo/1', above), '/evan_hakuya/status/123/photo/1')
})

test('recognises the focus page of an article', () => {
  assert.equal(isArticlePage('/Khazix0918/article/2124680457623425334'), true)
  assert.equal(isArticlePage('/Khazix0918/status/2124680457623425334'), false)
  assert.equal(isArticlePage('/i/article/123/media'), false)
})

test('recognises the media viewer', () => {
  assert.equal(isMediaLayer('/evan_hakuya/status/123/photo/1'), true)
  assert.equal(isMediaLayer('/i/web/status/123/video/2'), true)
  assert.equal(isMediaLayer('/evan_hakuya/status/123'), false)
  assert.equal(isMediaLayer('/evan_hakuya/photo'), false)
})

test('recognises feed pages', () => {
  assert.equal(feedKind('/home'), 'home')
  assert.equal(feedKind('/search'), 'search')
  assert.equal(feedKind('/hashtag/xrevamp'), 'search')
  assert.equal(feedKind('/evan_hakuya'), 'profile')
  assert.equal(feedKind('/evan_hakuya/with_replies'), 'profile')
  assert.equal(feedKind('/i/history'), 'history')
  assert.equal(feedKind('/i/history/likes'), 'history')
  assert.equal(feedKind('/i/bookmarks'), 'history')
  assert.equal(feedKind('/i/lists/123'), 'list')
})

test('leaves other pages alone', () => {
  for (const path of ['/', '/explore', '/notifications', '/i/lists/create', '/i/lists/123/members', '/evan_hakuya/lists', '/settings/account',
    '/evan_hakuya/media', '/evan_hakuya/status/123', '/i/web/status/123', '/evan_hakuya/followers']) {
    assert.equal(feedKind(path), null, path)
  }
})

test('keeps the current state on layer routes', () => {
  for (const path of ['/evan_hakuya/status/123/photo/1', '/i/web/status/123/video/1', '/compose/post',
    '/evan_hakuya/photo', '/i/keyboard_shortcuts']) {
    assert.equal(feedKind(path), 'keep', path)
  }
})
