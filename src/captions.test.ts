import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joinVtt, subtitlesOf } from './captions.ts'

test('the subtitles of a master playlist are found among the audio', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-MEDIA:NAME="Audio",TYPE=AUDIO,GROUP-ID="audio-32000",URI="/a.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="ko (auto-generated)",URI="/pl/s0/x.m3u8",LANGUAGE="ko"',
  ].join('\n')
  assert.deepEqual(subtitlesOf(master), { uri: '/pl/s0/x.m3u8', label: 'ko (auto-generated)', language: 'ko' })
  assert.equal(subtitlesOf('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI="/a.m3u8"'), undefined)
})

test('the parts of the captions become one file with one header', () => {
  const cue = (n: number) => `00:00:0${n}.000 --> 00:00:0${n}.500\ncue ${n}`
  assert.equal(joinVtt([`WEBVTT\n\n${cue(1)}\n`, `WEBVTT\r\nX-TIMESTAMP-MAP=LOCAL:0\r\n\r\n${cue(2)}\n\n${cue(3)}`]),
    `WEBVTT\n\n${cue(1)}\n\n${cue(2)}\n\n${cue(3)}`)
})
