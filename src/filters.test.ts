import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classicWords, kindsOf } from './filters.ts'

test('names what a timeline entry is', () => {
  assert.deepEqual(kindsOf('tweet-123', { retweet: false }), { kinds: [], quoted: undefined })
  assert.deepEqual(kindsOf('tweet-123', { retweet: true }).kinds, ['retweet'])
  assert.deepEqual(kindsOf('who-to-follow-1-user-2', null).kinds, ['suggest'])
  assert.deepEqual(kindsOf('messageprompt-1', null).kinds, ['prompt'])
  assert.deepEqual(kindsOf('promoted-tweet-123-4f2a', null).kinds, ['promoted'])
  assert.deepEqual(kindsOf('conversationthread-1 conversationthread-1-promoted-tweet-1-3be5', null).kinds, ['promoted'])
  assert.deepEqual(kindsOf('conversationthread-1 conversationthread-1-tweet-1', null).kinds, [])
  assert.deepEqual(kindsOf('tweetdetailrelatedtweets-1-tweet-2', null).kinds, ['more'])
  assert.deepEqual(kindsOf('tweet-1', { retweet: false, quotedType: 'TweetTombstone' }).kinds, ['tombstone'])
  assert.deepEqual(kindsOf('tweet-1', { retweet: false, quotedType: 'Tweet' }).kinds, [])
  assert.equal(kindsOf('tweet-1', { retweet: false, quotedName: 'KKong_1p' }).quoted, 'kkong_1p')
  assert.equal(kindsOf('tweet-1', { retweet: false, quotedName: 42 }).quoted, undefined)
})

test('puts the old words back', () => {
  assert.equal(classicWords('发帖', 'zh-Hans'), '发推')
  assert.equal(classicWords('显示 35 帖子', 'zh-Hans'), '显示 35 推文')
  assert.equal(classicWords('转帖', 'zh-Hans'), '转推')
  assert.equal(classicWords('Show 35 posts', 'en'), 'Show 35 Tweets')
  assert.equal(classicWords('Repost', 'en'), 'Retweet')
  assert.equal(classicWords('Postal code', 'en'), 'Postal code')
  assert.equal(classicWords('引用', 'zh-Hans'), '引用推文')
  assert.equal(classicWords('引用了这条', 'zh-Hans'), '引用了这条')
  assert.equal(classicWords('帖子活动', 'zh-Hans'), '推文互动')
  assert.equal(classicWords('Post your reply', 'en'), 'Tweet your reply')
  assert.equal(classicWords('Live on X', 'en'), 'Live on Twitter')
})
