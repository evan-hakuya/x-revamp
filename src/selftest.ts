import { t } from './i18n.ts'
import { SELF_TEST_TAB, pageWindow } from './page.ts'
import { checksFor, label } from './selftest-checks.ts'
import { RESUME, interactions, PLAYBOOK, rememberPlace, samePlace, STOPS, visit } from './selftest-tour.ts'
import { createStore, defaults, type Settings, type Store } from './settings.ts'

declare const GM_registerMenuCommand: ((name: string, run: () => void) => unknown) | undefined

export type Switch = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
export type Outcome = string | null // null: as it should be; 'skip' or 'skip: why': cannot tell here; another string: what is wrong
type When = (path: string, stop: string) => boolean
/**
 * A check. One run with the page as it is; or what a switch does, run with the switch off and then
 * on, and set back after. `slow` waits for xnote's next page check; `given` are other settings the
 * switch needs. `covers` names a switch that a check without a trial tests by its own button.
 */
export type Check =
  | { name: string; when?: When; covers?: Switch; run: () => Outcome | Promise<Outcome> }
  | { name: string; when?: When; switch: Switch; given?: Partial<Settings>; slow?: boolean; run: (on: boolean) => Outcome | Promise<Outcome> }
export type Result = { name: string; result: 'pass' | 'fail' | 'skip'; note: string }

const settle = (slow: boolean | undefined) =>
  slow ? new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 300)))) : Promise.resolve()

const skipped = (note: Outcome) => note !== null && /^skip(: |$)/.test(note)
const outcome = (name: string, note: Outcome): Result =>
  skipped(note) ? { name, result: 'skip', note: note!.replace(/^skip(: )?/, '') } : { name, result: note ? 'fail' : 'pass', note: note ?? '' }
const attempt = async (run: () => Outcome | Promise<Outcome>): Promise<Outcome> => {
  try {
    return await run()
  } catch (error) {
    return String(error)
  }
}

/**
 * Runs the checks that belong to this page. A switch's check runs off, then on, in a trial the
 * store does not save. It fails if either fails, and passes only if both pass: half a check would
 * prove nothing.
 */
export async function runChecks(checks: Check[], store: Pick<Store, 'trial'>, path: string, stop = ''): Promise<Result[]> {
  const results: Result[] = []
  for (const check of checks) {
    if (check.when && !check.when(path, stop)) {
      results.push({ name: check.name, result: 'skip', note: '' })
      continue
    }
    if (!('switch' in check)) {
      results.push(outcome(check.name, await attempt(check.run)))
      continue
    }
    const notes: Outcome[] = []
    for (const on of [false, true]) {
      const undo = store.trial({ enabled: true, ...check.given, [check.switch]: on })
      await settle(check.slow)
      notes.push(await attempt(() => check.run(on)))
      undo()
      await settle(check.slow)
    }
    const [off, on] = notes
    const failed = [off && !skipped(off) ? `off: ${off}` : '', on && !skipped(on) ? `on: ${on}` : ''].filter(Boolean).join(' · ')
    results.push(outcome(check.name, failed || off || on || null))
  }
  return results
}

/** One row per check from the rows of several pages: a failure anywhere counts, then a pass anywhere. */
export function merge(rows: Result[]): Result[] {
  const rank = { skip: 0, pass: 1, fail: 2 }
  const merged = new Map<string, Result>()
  for (const row of rows) {
    const known = merged.get(row.name)
    if (!known || rank[row.result] > rank[known.result]) merged.set(row.name, row)
    else if (row.result === known.result && row.note && !known.note.includes(row.note)) merged.set(row.name, { ...known, note: [known.note, row.note].filter(Boolean).join(' · ') })
  }
  return [...merged.values()]
}

/** Fails when a switch has no check and no step in the playbook. */
export function coverage(checks: Check[], elsewhere: Switch[]): Result {
  const covered = new Set<string>([...elsewhere, ...checks.flatMap((check) => ('switch' in check ? [check.switch] : check.covers ? [check.covers] : []))])
  const missing = Object.keys(defaults).filter((key) => key !== 'enabled' && typeof defaults[key as keyof Settings] === 'boolean' && !covered.has(key))
  return outcome('coverage', missing.length ? `no check: ${missing.join(', ')}` : null)
}

// The self-check runs in a tab of its own and reloads it, so what it knows stays in the tab's storage.
const KEY = 'xnote:selftest'
type Progress = { stage: number; rows: Result[]; place?: { id: string; offset: number } | undefined; kept?: [string, string][] }
// What X remembers in the browser and the tour changes: the open tab of Home and the recent searches.
const remembered = () => Object.entries({ ...localStorage } as Record<string, string>).filter(([key]) => /^(home\.selectedTimeline|search\.recent_searches)\./.test(key))
const progress = (): Progress => {
  try {
    return { stage: 0, rows: [], ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { stage: 0, rows: [] }
  }
}

/**
 * The settings of the self-check's tab: the defaults with nothing hidden, so that one switch
 * cannot cover up another, and timeline history only after the first load. Nothing is ever saved.
 */
export function selfTestStore(): Store {
  const values: Record<string, unknown> = { ...defaults }
  for (const key of Object.keys(values)) if (key.startsWith('hide')) values[key] = false
  for (const { key } of RESUME) values[key] = progress().stage > 0
  return createStore({ getItem: () => JSON.stringify(values), setItem() {} })
}

type Resume = { count(key: Switch & `resume${string}`): number; clear(key: Switch & `resume${string}`): void }

async function tour(store: Store, isBroken: () => boolean, resume: Resume, say: (text: string) => void) {
  const state = progress()
  const keep = () => sessionStorage.setItem(KEY, JSON.stringify(state))
  const checks = [...checksFor(isBroken), ...interactions(store)]
  if (state.stage === 0) {
    state.kept = remembered()
    for (const { key } of RESUME) resume.clear(key)
    for (const [at, stop] of STOPS.entries()) {
      say(`${at + 1}/${STOPS.length + RESUME.length} · ${stop.name}`)
      const missing = await visit(stop)
      if (missing) {
        state.rows.push(outcome(`page: ${stop.name}`, missing))
        continue
      }
      // The slow ones move the whole page: once each is enough.
      const passed = new Set(state.rows.filter((row) => row.result === 'pass').map((row) => row.name))
      const rows = await runChecks(checks.filter((check) => !(('slow' in check && check.slow) && passed.has(check.name))), store, location.pathname, stop.name)
      state.rows = merge([...state.rows, ...rows.map((row) => (row.result === 'fail' ? { ...row, note: `${stop.name}: ${row.note}` } : row))])
      stop.leave?.()
    }
    for (const { key } of RESUME) if (resume.count(key)) state.rows.push(outcome(label(key), `off: ${resume.count(key)} posts kept`))
    state.stage = 1
    keep()
    return location.assign('/home')
  }
  // Timeline history: two loads for each timeline, one to go down it, one to find the place again.
  const at = Math.floor((state.stage - 1) / 2)
  const timeline = RESUME[at]
  if (timeline) {
    say(`${STOPS.length + at + 1}/${STOPS.length + RESUME.length} · ${timeline.key}`)
    const again = state.stage % 2 === 0
    const missing = await visit({ name: timeline.key, path: '/home', tab: timeline.tab })
    let note: Outcome = missing
    if (!missing && again) note = state.place ? await samePlace(state.place) : 'no post was on screen'
    else if (!missing) {
      state.place = await rememberPlace()
      if (!resume.count(timeline.key)) note = 'on: no posts were kept'
    }
    if (note || again) state.rows = merge([...state.rows, outcome(label(timeline.key), note)])
    state.stage += note && !again ? 2 : 1
    keep()
    return location.assign('/home')
  }
  for (const { key } of RESUME) resume.clear(key)
  for (const [key, value] of state.kept ?? []) localStorage.setItem(key, value)
  for (const key of PLAYBOOK) state.rows.push({ name: label(key), result: 'skip', note: t('selfTestManual') })
  state.rows.push(coverage(checks, [...PLAYBOOK, ...RESUME.map(({ key }) => key)]))
  // The tab is an ordinary one again after the next load.
  sessionStorage.removeItem(KEY)
  pageWindow().name = ''
  return state.rows
}

const CSS = `
dialog.xnote-selftest { box-sizing: border-box; margin: auto; width: min(760px, 92vw); max-height: 80vh; padding: 16px 20px; border: 0; border-radius: 16px; outline: 0; background: Canvas; color: CanvasText; font: 14px/1.5 system-ui, sans-serif; }
dialog.xnote-selftest::backdrop { background: rgb(0 0 0 / 0.4); }
.xnote-selftest h2 { margin: 0 0 12px; font-size: 18px; }
.xnote-selftest p { margin: 0 0 16px; }
.xnote-selftest button { padding: 8px 20px; border: 0; border-radius: 9999px; background: rgb(29, 155, 240); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.xnote-selftest table { border-collapse: collapse; width: 100%; }
.xnote-selftest td { padding: 4px 8px; border-top: 1px solid color-mix(in srgb, CanvasText 12%, transparent); vertical-align: top; }
.xnote-selftest td:last-child { opacity: 0.7; overflow-wrap: anywhere; }
#xnote-selftest-progress { position: fixed; left: 50%; bottom: 20px; z-index: 2147483647; transform: translateX(-50%); padding: 8px 16px; border-radius: 9999px; background: rgb(29, 155, 240); color: #fff; font: 14px/20px system-ui, sans-serif; pointer-events: none; }
`
const MARK = { pass: '✅', fail: '❌', skip: '⏭️' }

function openDialog(title: string, content: HTMLElement[]) {
  const dialog = document.createElement('dialog')
  dialog.className = 'xnote-selftest'
  const style = document.createElement('style')
  style.textContent = CSS
  dialog.append(style, Object.assign(document.createElement('h2'), { textContent: title }), ...content)
  dialog.addEventListener('close', () => dialog.remove())
  dialog.addEventListener('click', (event) => event.target === dialog && dialog.close())
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

function report(results: Result[]) {
  const count = (result: Result['result']) => results.filter((r) => r.result === result).length
  const table = document.createElement('table')
  // Failures first, then skips, then passes.
  for (const r of [...results].sort((a, b) => 'fsp'.indexOf(a.result[0]!) - 'fsp'.indexOf(b.result[0]!))) {
    const row = table.insertRow()
    for (const text of [MARK[r.result], r.name, r.note || (r.result === 'skip' ? t('selfTestAbsent') : '')]) row.insertCell().textContent = text
  }
  openDialog(`${t('selfTest')} · ✅ ${count('pass')} ❌ ${count('fail')} ⏭️ ${count('skip')}`, [table])
}

/**
 * "xnote self-check" in the userscript manager's menu opens a tab that tests itself. For scripted
 * runs, xnoteSelfTest() does so in the tab it is called in; the rows end up in xnoteSelfTestResults.
 */
export function installSelfTest(store: Store, isBroken: () => boolean, resume: Resume) {
  const page = pageWindow() as Window & { xnoteSelfTest?: () => void; xnoteSelfTestResults?: Result[] }
  if (page.name === SELF_TEST_TAB) {
    const start = async () => {
      const pill = Object.assign(document.createElement('div'), { id: 'xnote-selftest-progress' })
      pill.append(Object.assign(document.createElement('style'), { textContent: CSS }), '')
      document.body.append(pill)
      const results = await tour(store, isBroken, resume, (text) => (pill.lastChild!.textContent = `${t('selfTest')} ${text}`))
      if (!results) return // the next load goes on
      pill.remove()
      page.xnoteSelfTestResults = results
      report(results)
    }
    if (document.readyState === 'complete') void start()
    else addEventListener('load', () => void start(), { once: true })
    return
  }
  page.xnoteSelfTest = () => {
    page.name = SELF_TEST_TAB
    sessionStorage.removeItem(KEY)
    location.assign('/home')
  }
  if (typeof GM_registerMenuCommand !== 'function') return
  GM_registerMenuCommand(t('selfTest'), () => {
    const start = Object.assign(document.createElement('button'), { textContent: t('selfTestStart') })
    const dialog = openDialog(t('selfTest'), [Object.assign(document.createElement('p'), { textContent: t('selfTestIntro') }), start])
    // A click in the page: the browser blocks a new tab from the manager's menu.
    start.onclick = () => {
      dialog.close()
      page.open('/home', SELF_TEST_TAB)
    }
  })
}
