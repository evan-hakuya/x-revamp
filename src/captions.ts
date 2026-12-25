import { addStyle, onPageChange } from './page.ts'

// Immersive Translate draws its captions in this element, next to the video.
const TRANSLATED = '#immersive-translate-caption-window'
// X's player box. The slider is in the page only while the controls show.
const PLAYER = '.xrevamp-on .isolate:has(> video)'

const CSS = `
${PLAYER}:has([role="slider"]) > ${TRANSLATED} { bottom: 60px !important; }
${PLAYER}.absolute.relative { position: absolute; }
`

/** Lets Immersive Translate caption X's videos in the viewer, clear of the controls. */
export function installCaptions() {
  addStyle(CSS)
  // It knows X's player box by the class `relative`, which the box in the viewer lacks.
  onPageChange(() => {
    for (const video of document.querySelectorAll('.xrevamp-on [role="dialog"] .isolate.absolute:not(.relative) > video')) video.parentElement!.classList.add('relative')
  })
}

/** The first subtitles of an HLS master playlist. */
export function subtitlesOf(master: string) {
  // shortcut: the first language only, add the others when a video turns up with several
  const line = master.split('\n').find((l) => l.startsWith('#EXT-X-MEDIA:') && l.includes('TYPE=SUBTITLES'))
  const value = (name: string) => line?.match(new RegExp(`[:,]${name}="([^"]*)"`))?.[1]
  const uri = value('URI')
  return uri ? { uri, label: value('NAME') ?? '', language: value('LANGUAGE') ?? '' } : undefined
}

/** One WebVTT file out of the parts of a playlist: the header of each part is dropped. */
export function joinVtt(parts: string[]) {
  return ['WEBVTT', ...parts.map((part) => part.replace(/\r\n?/g, '\n').replace(/^\uFEFF?WEBVTT.*\n(?:.+\n)*/, '').trim())].join('\n\n')
}

/** Gives a plain video the captions of the same video's HLS playlist, when it has any. */
export async function addCaptions(video: HTMLVideoElement, playlist: string) {
  const read = async (url: string) => {
    const answer = await fetch(url)
    if (!answer.ok) throw new Error(`${answer.status} ${url}`)
    return answer.text()
  }
  const found = subtitlesOf(await read(playlist))
  if (!found) return
  const list = new URL(found.uri, playlist).href
  const files = (await read(list)).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  const vtt = joinVtt(await Promise.all(files.map((file) => read(new URL(file, list).href))))
  const track = Object.assign(document.createElement('track'), { kind: 'subtitles', label: found.label, srclang: found.language, default: true })
  track.src = `data:text/vtt;charset=utf-8,${encodeURIComponent(vtt)}`
  video.append(track)
}
