import { t, type MessageKey } from './i18n.ts'
import type { DebugLog } from './debuglog.ts'
import { keyOf, showKey } from './debuglog.ts'
import { onPageChange } from './page.ts'
import pkg from '../package.json' with { type: 'json' }
import type { ResumeSwitch } from './resume.ts'
import { defaults, GROUPS, type Settings, type Store } from './settings.ts'
import { MORE } from './x.ts'
import { xIcon, type XIcon } from './x-icons.ts'

type Cache = { count(toggle: ResumeSwitch): number; clear(toggle: ResumeSwitch): void }
// Given by the userscript manager when the script header grants it.
declare const GM_registerMenuCommand: ((name: string, run: () => void) => unknown) | undefined
const RESUME: ResumeSwitch[] = ['resumeForYou', 'resumeFollowing', 'resumeLists']
// The lines that show what a cache holds, filled in each time the window opens.
const refreshers: (() => void)[] = []

const ENTRY_ID = 'xrevamp-entry'
const ICON =
  'M3 6h9v2H3V6zm13 0h5v2h-5V6zM3 16h3v2H3v-2zm7 0h11v2H10v-2zM12 4h2v6h-2V4zM6 14h2v6H6v-6z'

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings]

// The settings by what they change on X: a category on the left, its sections on the right. A long
// section is a page of its own, behind a row with a ›, as X's settings do. `part` sets off the rows
// of a page from one key on, under a line and a title.
type Section = { title?: MessageKey; keys: Exclude<keyof Settings, 'enabled'>[]; page?: true; part?: { from: keyof Settings; title: MessageKey } }
// Each category wears the icon of X that says the same; Appearance is X's own.
const categories: { title: MessageKey; icon: XIcon; sections: Section[] }[] = [
  {
    title: 'catLayout',
    icon: 'icon-grid',
    sections: [
      { title: 'subMasonry', keys: ['masonryHome', 'masonryProfile', 'masonrySearch', 'masonryHistory', 'masonryLists'] },
      { title: 'subWidth', keys: ['wideLayout', 'navNarrow'] },
      { title: 'subSize', keys: ['cardMinWidth', 'cardGap'] },
    ],
  },
  {
    title: 'catTimeline',
    icon: 'icon-timeline',
    sections: [
      { title: 'subResume', keys: ['resumeForYou', 'resumeFollowing', 'resumeLists'] },
      { title: 'subEntries', page: true, keys: ['hidePromoted', 'hideRetweets', 'hideSuggested', 'hidePrompts', 'hideGrokOffers', 'hideMorePosts', 'hideUnavailableQuotes', 'mutedQuotes'] },
      { title: 'subCardContent', keys: ['hideThreadReplies', 'hideQuotes'] },
    ],
  },
  {
    title: 'catPost',
    icon: 'icon-document',
    sections: [
      { title: 'subPopup', keys: ['detailOverlay', 'sheetCollapse'] },
      // hideViews is left out while X shows no views on its cards (docs/todo.md).
      { title: 'subActions', page: true, keys: ['hideReplyButton', 'hideRetweetButton', 'hideLikeButton', 'hideBookmarkButton', 'hideShareButton'] },
      { title: 'subPostMenu', keys: ['hideGrokExplain', 'hideViewActivity', 'shareImage'] },
    ],
  },
  {
    title: 'catMedia',
    icon: 'icon-photo',
    sections: [
      { title: 'subMedia', keys: ['mediaGrid'] },
      { title: 'subMediaZoom', keys: ['mediaCtrlPreview', 'mediaHoverPreview', 'hoverPlay'] },
      { title: 'subButtons', keys: ['hideGrokImagine'] },
      { title: 'subDownload', keys: ['downloadExternal', 'downloadNameTemplate'] },
    ],
  },
  {
    title: 'catNav',
    icon: 'icon-column',
    sections: [
      // In the order X shows them; the X-Revamp entry comes after "More".
      {
        title: 'subNavMain',
        page: true,
        keys: ['hideExploreNav', 'hideNotificationsNav', 'hideConnectNav', 'hideMessagesNav', 'hideCallsNav', 'hideGrokNav', 'hideHistoryNav', 'hideCreatorStudioNav', 'hideArticlesNav', 'hidePremiumNav', 'hideProfileNav', 'hideXRevampNav'],
      },
      // Jobs and Money were not on the page to look at; they close the menu.
      {
        title: 'subNavMore',
        page: true,
        keys: ['hideListsNav', 'hideCommunitiesNav', 'hideBusinessNav', 'hideAdsNav', 'hideAnalyticsNav', 'hideSpacesNav', 'hideJobsNav', 'hideMoneyNav'],
      },
      { title: 'subSidebar', page: true, keys: ['hideSideSearch', 'hideSidePremium', 'hideSideTrends', 'hideSidePeople', 'hideSideFilters', 'hideSideFooter', 'hideSideOther'] },
      {
        title: 'subExplore',
        page: true,
        keys: ['hideExploreTabExplore', 'hideExploreTabTrending', 'hideExploreTabNews', 'hideExploreTabSports', 'hideExploreTabEntertainment', 'hideExploreTrends', 'hideExplorePeople', 'hideExploreOther'],
        part: { from: 'hideExploreTrends', title: 'subExploreMix' },
      },
      { title: 'subDock', page: true, keys: ['dockSearch', 'dockTop', 'dockRefresh', 'hideGrokDock', 'hideChatDrawer'] },
      { title: 'subPageTop', keys: ['hideSubscribeButton', 'hideVerifiedCallout'] },
    ],
  },
  { title: 'catPromo', icon: 'icon-megaphone', sections: [{ keys: [] }] }, // filled by groupRow()
  {
    title: 'catLook',
    icon: 'icon-settings-slider',
    sections: [
      { title: 'subClassic', keys: ['birdLogo', 'premiumCheck'] },
      { title: 'subButtons', keys: ['monochromeFollow'] },
      { title: 'subText', keys: ['navNormalFont', 'menuNormalFont'] },
    ],
  },
  { title: 'catBackup', icon: 'icon-download', sections: [] }, // filled by backup()
  // The bug of X's own Troubleshooting, under its settings of chat.
  { title: 'catDebug', icon: 'icon-bug', sections: [{ title: 'subDebugLog', keys: ['debugLog', 'debugMarkKey'] }] }, // and troubleshoot()
  // X's own "More resources", which holds its About.
  { title: 'catAbout', icon: 'icon-more-dots-hor-circle', sections: [] }, // filled by about()
]
// Among the floating buttons the switches say what shows, so these two read the other way round.
const inverted: (keyof Settings)[] = ['hideGrokDock', 'hideChatDrawer']
const isOn = (values: Settings, key: keyof Settings) => Boolean(values[key]) !== inverted.includes(key)
const limits: Record<KeysOf<number>, [number, number]> = { cardMinWidth: [160, 800], cardGap: [0, 48], hoverPlay: [0, 5000], mediaHoverPreview: [0, 5000] }
// A line of explanation below the name of a setting.
const hints: Partial<Record<keyof Settings, MessageKey>> = {
  enabled: 'enabledHint',
  debugLog: 'debugLogHint',
  debugMarkKey: 'debugMarkKeyHint',
  birdLogo: 'classicHint',
  hideThreadReplies: 'shareSameHint',
  hideQuotes: 'shareSameHint',
  downloadExternal: 'downloadExternalHint',
  detailOverlay: 'detailOverlayHint',
  wideLayout: 'wideLayoutHint',
  hidePrompts: 'hidePromptsHint',
  masonryHistory: 'masonryHistoryHint',
  sheetCollapse: 'sheetCollapseHint',
  hideSidePeople: 'hideSidePeopleHint',
  hideSideOther: 'hideSideOtherHint',
  hideSubscribeButton: 'hideSubscribeButtonHint',
  hideExploreOther: 'hideExploreOtherHint',
  hideExploreTabExplore: 'hideExploreTabExploreHint',
  hideGrokExplain: 'hideGrokExplainHint',
  hideGrokImagine: 'hideGrokImagineHint',
}

// The look of X's own settings window (x.com/settings), measured: its sizes, and the colours of X's
// design tokens, which follow X's theme. The fallbacks are for a page without the tokens.
const CSS = `
#xrevamp-panel {
  --fg: var(--x-fg-primary, CanvasText); --fg2: var(--x-fg-secondary, GrayText); --brand: var(--x-btn-brand, rgb(29, 155, 240));
  --line: var(--x-border-normal, rgb(128 128 128 / 0.3)); --divider: var(--x-border-divider, rgb(128 128 128 / 0.15));
  --hover: color-mix(in srgb, currentColor 5%, transparent); --selected: color-mix(in srgb, currentColor 7%, transparent);
  margin: auto; /* X's page clears every margin, which takes a modal dialog out of the centre */
  width: min(960px, calc(100vw - 64px));
  height: min(680px, 88vh);
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: var(--x-bg-modal, Canvas);
  color: var(--fg);
  font: 15px/20px TwitterChirp, -apple-system, system-ui, sans-serif;
  overflow: hidden;
}
#xrevamp-panel[open] { display: grid; grid-template: auto 1fr / 280px 1fr; }
#xrevamp-panel::backdrop { background: rgb(0 0 0 / 0.4); }
#xrevamp-panel svg { width: 20px; height: 20px; flex: none; }
#xrevamp-panel button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
#xrevamp-panel :is(input, textarea):focus-visible, #xrevamp-panel button:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }

/* The left column: the master switch, the search box and the categories. */
#xrevamp-panel .xrevamp-side { grid-area: 1 / 1 / 3 / 2; display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); }
#xrevamp-panel .xrevamp-master { margin: 8px 4px 0; padding: 12px 16px; }
#xrevamp-panel .xrevamp-search { position: relative; margin: 8px 16px; }
#xrevamp-panel .xrevamp-search svg { position: absolute; left: 14px; top: 10px; color: var(--fg2); pointer-events: none; }
#xrevamp-panel .xrevamp-search input { box-sizing: border-box; width: 100%; height: 40px; padding: 0 16px 0 44px; border-radius: 9999px; }
#xrevamp-panel nav { flex: 1; overflow-y: auto; padding: 4px 8px 16px; }
#xrevamp-panel nav button {
  display: flex; align-items: center; gap: 16px; box-sizing: border-box; width: calc(100% - 8px); min-height: 44px; margin: 0 4px;
  padding: 10px 16px 10px 12px; border-radius: 9999px; text-align: start; transition: background-color 0.15s ease-out;
}
#xrevamp-panel nav button:hover { background: var(--hover); }
#xrevamp-panel nav button[aria-current="true"] { background: var(--selected); }
#xrevamp-panel nav hr { margin: 8px 16px; border: 0; border-top: 1px solid var(--line); }
/* With X-Revamp off the settings still edit, but read as not in effect. */
#xrevamp-panel:has(.xrevamp-master input:not(:checked)) :is(nav, main) { opacity: 0.45; }

/* The right column: a title bar with the title in the middle, back on the left, close on the right. */
#xrevamp-panel header { grid-area: 1 / 2; display: grid; grid-template-columns: 36px 1fr 36px; align-items: center; gap: 8px; min-height: 64px; box-sizing: border-box; padding: 12px 16px 4px; }
#xrevamp-panel h2 { grid-column: 2; margin: 0; overflow: hidden; font-size: 17px; line-height: 20px; font-weight: 700; text-align: center; white-space: nowrap; text-overflow: ellipsis; }
#xrevamp-panel header button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border-radius: 9999px; transition: background-color 0.15s ease-out; }
#xrevamp-panel header button:hover { background: var(--hover); }
#xrevamp-panel header button[hidden] { display: none; }
#xrevamp-panel header button:last-child { grid-column: 3; }
#xrevamp-panel main { grid-area: 2 / 2; min-height: 0; padding: 0 8px 24px; overflow-y: auto; scrollbar-gutter: stable; }

/* A group: a grey title, a line above every one but the first. */
#xrevamp-panel h3 { margin: 0; padding: 12px 16px 4px; color: var(--fg2); font-size: 13px; line-height: 16px; font-weight: 400; }
#xrevamp-panel main > div > h3:not(:first-child) { margin-top: 12px; border-top: 1px solid var(--divider); }
/* Above a › row the line is its own: the row's round corners would bend it. */
#xrevamp-panel main > div > .xrevamp-drill:not(:first-child, .xrevamp-drill + .xrevamp-drill) { position: relative; margin-top: 25px; }
#xrevamp-panel main > div > .xrevamp-drill:not(:first-child, .xrevamp-drill + .xrevamp-drill)::before { content: ''; position: absolute; top: -13px; left: -4px; right: -4px; border-top: 1px solid var(--divider); }
#xrevamp-panel main > div > h3:not(:first-child) { padding-top: 20px; }
#xrevamp-panel section > h3 { margin: 12px -4px 0; padding: 20px 20px 4px; border-top: 1px solid var(--divider); }

/* A setting: name and explanation on the left, the control on the right; no lines between. */
#xrevamp-panel label { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 48px; box-sizing: border-box; padding: 12px 16px; cursor: pointer; }
#xrevamp-panel label > span { display: flex; flex-direction: column; gap: 4px; font-weight: 500; }
#xrevamp-panel small { display: block; color: var(--fg2); font-size: 13px; line-height: 16px; font-weight: 400; }
#xrevamp-panel .xrevamp-empty { padding: 12px 16px; color: var(--fg2); }
#xrevamp-panel label > input:first-child { order: 1; }
#xrevamp-panel .xrevamp-cache button { margin-left: 8px; padding: 0; color: var(--brand); font-size: 13px; }
#xrevamp-panel .xrevamp-cache button:hover { text-decoration: underline; }
#xrevamp-panel .xrevamp-cache button:disabled { color: inherit; opacity: 0.5; text-decoration: none; cursor: default; }

/* A row that opens a page: the name, how many of its switches are on, and a ›. */
#xrevamp-panel .xrevamp-drill {
  display: flex; align-items: center; gap: 16px; box-sizing: border-box; width: calc(100% - 8px); min-height: 44px; margin: 0 4px;
  padding: 10px 16px 10px 12px; border-radius: 16px; text-align: start; transition: background-color 0.15s ease-out, border-radius 0s;
}
#xrevamp-panel .xrevamp-drill:hover { background: var(--hover); }
#xrevamp-panel .xrevamp-drill > span:first-child { flex: 1; font-weight: 500; }
#xrevamp-panel .xrevamp-drill > span:nth-child(2) { color: var(--fg2); }
#xrevamp-panel .xrevamp-drill svg { color: var(--fg2); }
/* A page's rows show behind its row, and all of them while searching. */
#xrevamp-panel main:not(.xrevamp-searching) :is(.xrevamp-page, .xrevamp-page-title) { display: none; }
#xrevamp-panel main.xrevamp-searching :is(.xrevamp-drill, section > h3) { display: none; }
#xrevamp-panel main.xrevamp-searching :is(.xrevamp-backup, .xrevamp-tools, .xrevamp-about, .xrevamp-miss) { display: none !important; }
#xrevamp-panel main > .xrevamp-opened > :not(.xrevamp-open) { display: none !important; }
#xrevamp-panel main > .xrevamp-opened > .xrevamp-open { display: block !important; }

/* X's switch: grey off, brand blue on, a white knob that slides. The checkbox stays a checkbox. */
#xrevamp-panel input[type="checkbox"] {
  appearance: none; position: relative; flex: none; width: 34px; height: 20px; margin: 0; border-radius: 9999px;
  background: var(--x-neutral-500, gray); cursor: pointer; transition: background-color 0.2s;
}
#xrevamp-panel input[type="checkbox"]::before {
  content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / 0.15); transition: transform 0.2s;
}
#xrevamp-panel input[type="checkbox"]:checked { background: var(--brand); }
#xrevamp-panel input[type="checkbox"]:checked::before { transform: translateX(14px); }
#xrevamp-panel input[type="checkbox"]:indeterminate { background: color-mix(in srgb, var(--brand) 50%, var(--x-neutral-500, gray)); }
#xrevamp-panel input[type="checkbox"]:indeterminate::before { transform: translateX(7px); }
#xrevamp-panel input[type="checkbox"]:hover { opacity: 0.9; }
@media (prefers-reduced-motion: reduce) { #xrevamp-panel input[type="checkbox"], #xrevamp-panel input[type="checkbox"]::before { transition: none; } }

/* Fields: X's grey filled box, a brand border when in use. */
#xrevamp-panel :is(input[type="number"], input[type="text"], input[type="search"], textarea) {
  flex: none; border: 1px solid transparent; background: var(--hover); color: inherit; font: inherit; outline: none;
}
#xrevamp-panel :is(input[type="number"], input[type="text"], textarea) { padding: 8px 12px; border-radius: 8px; }
#xrevamp-panel :is(input, textarea):focus { border-color: var(--brand); background: transparent; }
#xrevamp-panel input:invalid { border-color: var(--x-border-destructive, rgb(244, 33, 46)); }
#xrevamp-panel input[type="number"] { width: 96px; }
#xrevamp-panel label:has(> input[type="text"]) { flex-direction: column; align-items: stretch; gap: 8px; cursor: default; }
#xrevamp-panel input[type="text"] { box-sizing: border-box; width: 100%; }
#xrevamp-panel details { padding: 0 16px 12px; font-size: 13px; }
#xrevamp-panel label details { padding: 0; }
#xrevamp-panel summary { width: max-content; color: var(--fg2); cursor: pointer; }
#xrevamp-panel details dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 8px 0 0; }
#xrevamp-panel details :is(dt, dd) { margin: 0; }
#xrevamp-panel details dt { font-family: ui-monospace, Menlo, monospace; }
#xrevamp-panel [role="status"] { margin: 0; padding: 12px 16px; color: var(--x-border-destructive, rgb(244, 33, 46)); }
#xrevamp-panel textarea { box-sizing: border-box; width: 100%; height: 160px; margin-top: 8px; resize: vertical; font: 12px/16px ui-monospace, Menlo, monospace; }
#xrevamp-panel :is(.xrevamp-backup, .xrevamp-tools) > small { display: block; padding: 0 16px; }
#xrevamp-panel .xrevamp-about > p { margin: 0; padding: 12px 16px; color: var(--fg2); }
#xrevamp-panel .xrevamp-about dl { display: grid; grid-template-columns: max-content 1fr; gap: 12px 32px; margin: 0; padding: 4px 16px 12px; }
#xrevamp-panel .xrevamp-about :is(dt, dd) { margin: 0; }
#xrevamp-panel .xrevamp-about dt { color: var(--fg2); }
#xrevamp-panel .xrevamp-about a { color: var(--brand); text-decoration: none; }
#xrevamp-panel .xrevamp-about a:hover { text-decoration: underline; }
#xrevamp-panel .xrevamp-backup > textarea { width: calc(100% - 32px); margin: 8px 16px 0; }
#xrevamp-panel .xrevamp-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; }
#xrevamp-panel .xrevamp-actions button { min-height: 36px; padding: 0 16px; border: 1px solid var(--line); border-radius: 9999px; font-weight: 700; }
#xrevamp-panel .xrevamp-actions button:hover { background: var(--hover); }
#xrevamp-panel .xrevamp-actions output { color: var(--fg2); font-size: 13px; }
`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  return node
}

/** One setting as a row: a switch, a number or a text field, by the type of its value. */
function row(store: Store, key: keyof Settings, cache?: Cache) {
  const label = el('label')
  const text = el('span', t(key))
  const input = el('input')
  const value = store.get()[key]
  const hint = hints[key]
  if (hint) text.append(el('small', t(hint)))
  if (typeof value === 'boolean') {
    const toggle = RESUME.find((name) => name === key)
    if (cache && toggle) {
      const line = el('small')
      line.className = 'xrevamp-cache'
      const count = el('span')
      const clear = el('button', t('clearCache'))
      clear.type = 'button'
      const refresh = () => {
        const posts = cache.count(toggle)
        count.textContent = t('cachedPosts').replace('{n}', String(posts))
        clear.textContent = t('clearCache')
        clear.disabled = posts === 0
      }
      let armed = 0
      clear.addEventListener('click', (event) => {
        event.preventDefault() // a click in a label would also flip its switch
        // The first click asks; a second one within 3 seconds clears.
        if (!armed) {
          clear.textContent = t('clearConfirm')
          armed = window.setTimeout(() => ((armed = 0), refresh()), 3000)
          return
        }
        clearTimeout(armed)
        armed = 0
        cache.clear(toggle)
        refresh()
      })
      refreshers.push(refresh)
      line.append(count, clear)
      text.append(line)
    }
    input.type = 'checkbox'
    input.setAttribute('role', 'switch')
    input.addEventListener('change', () => store.set(key as KeysOf<boolean>, input.checked !== inverted.includes(key)))
  } else if (typeof value === 'number') {
    const [min, max] = limits[key as KeysOf<number>]
    input.type = 'number'
    input.min = String(min)
    input.max = String(max)
    const ms = key === 'hoverPlay' || key === 'mediaHoverPreview'
    text.append(el('small', `${ms ? t('millisecondsHint') + ' · ' : ''}${min}–${max}`))
    // Valid input applies as it is typed; on leaving the field the rest is brought into range.
    input.addEventListener('input', () => input.validity.valid && input.value && store.set(key as KeysOf<number>, input.valueAsNumber))
    input.addEventListener('change', () => {
      const typed = input.valueAsNumber
      const next = Number.isNaN(typed) ? store.get()[key as KeysOf<number>] : Math.min(max, Math.max(min, Math.round(typed)))
      input.valueAsNumber = next
      store.set(key as KeysOf<number>, next)
    })
  } else if (key === 'debugMarkKey') {
    // Records the next key pressed with a modifier; a key alone is one of X's shortcuts.
    input.type = 'text'
    input.readOnly = true
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Tab' || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'Escape') return input.blur()
      if (!event.ctrlKey && !event.altKey && !event.metaKey) return
      store.set('debugMarkKey', keyOf(event))
      input.value = showKey(keyOf(event))
    })
  } else {
    if (key !== 'downloadNameTemplate') text.append(el('small', t('namesHint')))
    input.type = 'text'
    input.addEventListener('input', () => store.set(key as KeysOf<string>, input.value))
  }
  // Follow changes from elsewhere, such as an import; not while the user types in this field.
  store.subscribe((values) => {
    if (key === 'downloadNameTemplate') label.hidden = values.downloadExternal
    if (document.activeElement === input) return
    const next = values[key]
    if (typeof next === 'boolean') input.checked = isOn(values, key)
    else if (typeof next === 'number') input.valueAsNumber = next
    else input.value = key === 'debugMarkKey' ? showKey(next) : next
  })
  label.append(text, input)
  // A label controls its first labelable element; the switch goes first so the Clear button does not take the label.
  if (text.querySelector('button')) label.prepend(input)
  if (key === 'downloadNameTemplate') label.append(placeholders())
  return label
}

/** The placeholders of the download filename, folded until asked for. */
function placeholders() {
  const details = el('details')
  const list = el('dl')
  const rows: [string, MessageKey][] = [
    ['{{authorID}}', 'phAuthorID'],
    ['{{tweetID}}', 'phTweetID'],
    ['{{index}}', 'phIndex'],
    ['{{yyyy}} {{mm}} {{dd}}', 'phDate'],
    ['{{hh}} {{min}} {{ss}}', 'phTime'],
  ]
  for (const [name, key] of rows) list.append(el('dt', name), el('dd', t(key)))
  details.append(el('summary', t('downloadNameHint')), list)
  return details
}

/** A master switch, such as "Hide all of Grok": no setting of its own, it sets every switch of its group. In the middle when only some are on. */
function groupRow(store: Store, group: keyof typeof GROUPS) {
  const keys: readonly KeysOf<boolean>[] = GROUPS[group]
  const label = el('label')
  label.dataset.group = group
  const text = el('span', t(group))
  text.append(el('small', t(`${group}Hint`)))
  const input = el('input')
  input.type = 'checkbox' // without the switch role, which has no mixed state
  input.addEventListener('change', () => store.setAll(Object.fromEntries(keys.map((key) => [key, input.checked]))))
  store.subscribe((values) => {
    const on = keys.filter((key) => values[key]).length
    input.checked = on === keys.length
    input.indeterminate = on > 0 && on < keys.length
  })
  label.append(text, input)
  return label
}

/** Export the settings as JSON to copy or download; import them from pasted text or a file. */
const actions = (...nodes: Node[]) => {
  const box = el('div')
  box.className = 'xrevamp-actions'
  box.append(...nodes)
  return box
}
const button = (key: MessageKey, run: () => void) => {
  const node = el('button', t(key))
  node.type = 'button'
  node.addEventListener('click', run)
  return node
}

/** Hands the user a file of `text`. */
function saveFile(text: string, name: string, type: string) {
  const link = el('a')
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

export type Tools = { log: DebugLog; selfTest: () => void }

/** Below the debug log's switch: what it holds, and the self-check. */
function troubleshoot(tools: Tools) {
  const status = el('output')
  const refresh = () => (status.textContent = t('debugCount').replace('{n}', String(tools.log.count())))
  refreshers.push(refresh)
  const copy = button('copyText', () => {
    navigator.clipboard.writeText(tools.log.text()).then(() => (status.textContent = t('copied')), refresh)
  })
  const download = button('downloadFile', () => saveFile(tools.log.text(), `x-revamp-debug-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.log`, 'text/plain'))
  const clear = button('clearCache', () => {
    tools.log.clear()
    refresh()
  })
  const box = el('div')
  box.className = 'xrevamp-tools'
  box.append(
    actions(copy, download, clear, status),
    el('h3', t('selfTest')),
    el('small', t('selfTestIntro')),
    actions(button('selfTestStart', tools.selfTest)),
  )
  return box
}

const REPO = 'https://github.com/evan-hakuya/x-revamp'

/** What X-Revamp is: its version, where it lives and where to tell about a problem. */
function about() {
  const box = el('div')
  box.className = 'xrevamp-about'
  const list = el('dl')
  const link = (href: string, text = href.replace('https://', '')) => {
    const a = el('a', text)
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener'
    return a
  }
  const rows: [MessageKey, Node | string][] = [
    ['aboutVersion', `v${pkg.version}`],
    ['aboutHome', link(REPO)],
    ['aboutReleases', link(`${REPO}/releases`)],
    ['aboutIssues', link(`${REPO}/issues`)],
    ['aboutLicense', pkg.license],
  ]
  for (const [key, value] of rows) {
    const dd = el('dd')
    dd.append(value)
    list.append(el('dt', t(key)), dd)
  }
  box.append(el('p', t('aboutText')), list)
  return box
}

function backup(store: Store) {
  const exported = el('textarea')
  exported.readOnly = true
  exported.setAttribute('aria-label', t('subExport'))
  store.subscribe((values) => (exported.value = JSON.stringify(values, null, 2)))
  // Most people only want the file; the text folds away until asked for.
  const shown = el('details')
  shown.append(el('summary', t('viewJson')), exported)
  const exportStatus = el('output')
  const copy = button('copyText', () => {
    navigator.clipboard.writeText(exported.value).then(
      () => (exportStatus.textContent = t('copied')),
      () => ((shown.open = true), exported.select()), // no clipboard access: leave it selected to copy by hand
    )
  })
  const download = button('downloadFile', () => saveFile(exported.value, 'x-revamp-settings.json', 'application/json'))

  const pasted = el('textarea')
  pasted.spellcheck = false
  pasted.setAttribute('aria-label', t('subImport'))
  const file = el('input')
  file.type = 'file'
  file.accept = '.json,application/json,text/plain'
  file.hidden = true
  file.addEventListener('change', () => {
    void file.files?.[0]?.text().then((text) => (pasted.value = text))
    file.value = '' // the same file can be chosen again
  })
  const importStatus = el('output')
  // Importing and restoring replace every setting, so the settings before can be put back.
  let before = ''
  const undo = button('undo', () => {
    store.load(before)
    importStatus.textContent = t('undone')
    undo.hidden = true
  })
  undo.hidden = true
  const replace = (text: string, done: (count: number) => string) => {
    const previous = JSON.stringify(store.get())
    const count = store.load(text) // throws, changing nothing, on text that is not settings
    before = previous
    importStatus.textContent = done(count)
    undo.hidden = false
  }
  const load = button('importSettings', () => {
    try {
      replace(pasted.value, (count) => t('imported').replace('{n}', String(count)))
      pasted.value = ''
    } catch {
      importStatus.textContent = t('importFailed')
      undo.hidden = true
    }
  })
  const reset = button('restoreDefaults', () => replace(JSON.stringify(defaults), () => t('restored')))

  return [
    el('h3', t('subExport')),
    actions(copy, download, exportStatus),
    shown,
    el('h3', t('subImport')),
    el('small', t('importHint')),
    pasted,
    actions(button('chooseFile', () => file.click()), load, reset, file, importStatus, undo),
  ]
}

function createPanel(store: Store, notice: HTMLElement, cache?: Cache, tools?: Tools) {
  document.head.append(el('style', CSS))

  const dialog = el('dialog')
  dialog.id = 'xrevamp-panel'
  dialog.setAttribute('aria-label', t('settings'))
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener('click', (event) => event.target === dialog && dialog.close())
  const iconButton = (label: MessageKey, icon: XIcon, run: () => void) => {
    const button = el('button')
    button.type = 'button'
    button.innerHTML = xIcon(icon)
    button.setAttribute('aria-label', t(label))
    button.addEventListener('click', run)
    return button
  }

  // Left: the master switch stays in sight whichever category is open; then search and the categories.
  // Not an <aside>: beside a <main> it would match X's right sidebar, which X-Revamp's rules hide.
  const aside = el('div')
  aside.className = 'xrevamp-side'
  const master = row(store, 'enabled')
  master.classList.add('xrevamp-master')
  const search = el('input')
  search.type = 'search'
  search.placeholder = t('searchSettings')
  search.setAttribute('aria-label', t('searchSettings'))
  const searchBox = el('div')
  searchBox.className = 'xrevamp-search'
  searchBox.innerHTML = xIcon('icon-search')
  searchBox.append(search)
  const nav = el('nav')
  nav.setAttribute('aria-label', t('settings'))
  aside.append(master, searchBox, nav)

  // Right: the title bar, then the page.
  const header = el('header')
  const heading = el('h2')
  const back = iconButton('back', 'icon-arrow-left', () => show(current))
  header.append(back, heading, iconButton('close', 'icon-close-md', () => dialog.close()))
  const main = el('main')
  const empty = el('p', t('noMatch'))
  empty.className = 'xrevamp-empty'
  empty.hidden = true
  main.append(notice, empty)

  const pages = categories.map(({ title, icon, sections }, index) => {
    const page = el('div')
    // The pages go after the rest, so the rows that open them stand together.
    const behind: HTMLElement[] = []
    for (const section of sections) {
      const heading3 = section.title ? el('h3', t(section.title)) : null
      const box = el('section')
      box.append(...section.keys.map((key) => row(store, key, cache)))
      if (section.part) box.children[section.keys.indexOf(section.part.from as never)]!.before(el('h3', t(section.part.title)))
      if (section.page && section.title) {
        // A row that opens the section as a page, with how many of its switches are on.
        const open = el('button')
        open.type = 'button'
        open.className = 'xrevamp-drill'
        const count = el('span')
        open.append(el('span', t(section.title)), count)
        open.insertAdjacentHTML('beforeend', xIcon('icon-chevron-right-md'))
        const switches = section.keys.filter((key) => typeof defaults[key] === 'boolean')
        store.subscribe((values) => (count.textContent = `${switches.filter((key) => isOn(values, key)).length} / ${switches.length}`))
        open.addEventListener('click', () => openPage(page, box, section.title!))
        heading3!.className = 'xrevamp-page-title'
        box.className = 'xrevamp-page'
        page.append(open)
        behind.push(heading3!, box)
        continue
      }
      if (heading3) page.append(heading3)
      page.append(box)
    }
    page.append(...behind)
    if (title === 'catPromo') page.querySelector('section')!.append(groupRow(store, 'hideGrok'), groupRow(store, 'hideUpsells'))
    if (title === 'catBackup') {
      page.className = 'xrevamp-backup'
      page.append(...backup(store))
      nav.append(el('hr')) // apart from the settings, as X sets off its own last group
    }
    if (title === 'catDebug' && tools) page.append(troubleshoot(tools))
    if (title === 'catAbout') page.append(about())
    const tab = el('button')
    tab.type = 'button'
    tab.innerHTML = xIcon(icon)
    tab.append(t(title))
    tab.addEventListener('click', () => show(index))
    // Up and down arrows move between the categories, as in a list of tabs.
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (!step) return
      event.preventDefault()
      const next = (index + step + categories.length) % categories.length
      show(next)
      pages[next].tab.focus()
    })
    nav.append(tab)
    main.append(page)
    return { tab, page, title }
  })
  let current = 0
  const closePage = () => {
    for (const node of main.querySelectorAll('.xrevamp-opened, .xrevamp-open')) node.classList.remove('xrevamp-opened', 'xrevamp-open')
    back.hidden = true
  }
  const openPage = (page: HTMLElement, box: HTMLElement, title: MessageKey) => {
    page.classList.add('xrevamp-opened')
    box.classList.add('xrevamp-open')
    heading.textContent = t(title)
    back.hidden = false
    main.scrollTop = 0
    back.focus({ focusVisible: false } as FocusOptions)
  }
  const show = (index: number) => {
    current = index
    closePage()
    search.value = ''
    main.classList.remove('xrevamp-searching')
    empty.hidden = true
    heading.textContent = t(pages[index].title)
    pages.forEach(({ tab, page }, other) => {
      tab.setAttribute('aria-current', String(other === index))
      page.hidden = other !== index
    })
    main.scrollTop = 0
  }
  show(0)
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase()
    if (!query) return show(current)
    closePage()
    heading.textContent = t('settings')
    main.classList.add('xrevamp-searching')
    let found = false
    for (const { tab, page } of pages) {
      tab.setAttribute('aria-current', 'false')
      page.hidden = false
      // A section with no match hides with its title, the h3 before it.
      for (const section of page.querySelectorAll('section')) {
        let any = false
        for (const label of section.querySelectorAll<HTMLElement>(':scope > label')) {
          const hit = !label.hidden && label.textContent!.toLowerCase().includes(query)
          label.classList.toggle('xrevamp-miss', !hit)
          any ||= hit
        }
        section.classList.toggle('xrevamp-miss', !any)
        if (section.previousElementSibling?.tagName === 'H3') section.previousElementSibling.classList.toggle('xrevamp-miss', !any)
        found ||= any
      }
    }
    empty.hidden = found
    main.scrollTop = 0
  })

  dialog.append(aside, header, main)
  document.body.append(dialog)
  return dialog
}

export function installPanel(store: Store, getNotice: () => MessageKey | null, cache?: Cache, tools?: Tools) {
  let dialog: HTMLDialogElement | undefined
  const notice = el('p')
  notice.setAttribute('role', 'status')

  const open = () => {
    dialog ??= createPanel(store, notice, cache, tools)
    for (const refresh of refreshers) refresh()
    const message = getNotice()
    notice.hidden = !message
    notice.textContent = message ? t(message) : ''
    dialog.showModal()
    // showModal focuses the first control, the master switch, where a stray Space would turn X-Revamp off.
    const tab = dialog.querySelector<HTMLElement>('nav [aria-current="true"]') ?? dialog.querySelector('.xrevamp-side input[type="search"]')
    tab?.focus({ focusVisible: false } as FocusOptions)
  }

  // The entry is a clone of X's "More" button, so it gets X's own look, hover and width from its classes.
  const ensureEntry = () => {
    const more = document.querySelector(MORE)
    if (!more) return
    if (more.nextElementSibling?.id === ENTRY_ID) return
    document.getElementById(ENTRY_ID)?.remove()

    const entry = more.cloneNode(true) as HTMLElement
    entry.id = ENTRY_ID
    for (const name of ['data-slot', 'aria-haspopup', 'aria-expanded', 'data-trigger-disabled']) entry.removeAttribute(name)
    entry.setAttribute('aria-label', t('settings'))
    const svg = entry.querySelector('svg')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', ICON)
    svg?.removeAttribute('data-icon')
    svg?.replaceChildren(path)
    const label = entry.querySelector('span[data-label]')
    label?.setAttribute('data-label', 'X-Revamp')
    if (label) label.textContent = 'X-Revamp'
    entry.addEventListener('click', open)
    more.after(entry)
  }

  // X re-renders its navigation, so keep the entry in place.
  onPageChange(ensureEntry)
  ensureEntry()

  // The manager's menu opens the window too. Its entry is what lets the navigation's entry hide.
  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand(t('settings'), open)
    document.documentElement.classList.add('xrevamp-menu')
  }
}
