import { t } from './i18n.ts'
import { addStyle, onPageChange } from './page.ts'
import { feedKind, pagePath } from './route.ts'
import type { Store } from './settings.ts'
import { DOCK, NAV, SEARCH_INPUT, SIDEBAR } from './x.ts'

type Resume = { keepsHere(): boolean; clearHere(): Promise<unknown> }

// Arrow up and a circular arrow, drawn on X's 24 × 24 grid.
const UP = 'M12 3.59l7.457 7.45-1.414 1.42L13 7.41V21h-2V7.41l-5.043 5.05-1.414-1.42L12 3.59z'
const REFRESH =
  'M12 4c-4.42 0-8 3.58-8 8s3.58 8 8 8c3.73 0 6.86-2.55 7.75-6h-2.08c-.82 2.33-3.04 4-5.67 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35C16.2 4.9 14.21 4 12 4z'
// X's search icon.
const SEARCH =
  'M10.25 3.75c-3.59 0-6.5 2.91-6.5 6.5s2.91 6.5 6.5 6.5c1.795 0 3.419-.726 4.596-1.904 1.178-1.177 1.904-2.801 1.904-4.596 0-3.59-2.91-6.5-6.5-6.5zm-8.5 6.5c0-4.694 3.806-8.5 8.5-8.5s8.5 3.806 8.5 8.5c0 1.986-.682 3.815-1.824 5.262l4.781 4.781-1.414 1.414-4.781-4.781c-1.447 1.142-3.276 1.824-5.262 1.824-4.694 0-8.5-3.806-8.5-8.5z'
// X's dropdown of recent searches and suggestions: a popup at the end of <body>, not in the form.
const DROPDOWN = '[data-slot="xds-combobox-content"]'

// The buttons join X's own column of floating buttons (Grok, the chat drawer) at its top, and wear
// the classes of X's Grok button, so they follow X's look and theme; hiding Grok or the chat drawer
// lets them move down. The tooltip is X's: black at 80%, white 11px text.
const CSS = `
#xrevamp-dock { display: contents; }
/* shortcut: without X's column (not seen when logged in) the buttons stand alone and unstyled; copy
   the old own style back if that page turns up. */
body > #xrevamp-dock { position: fixed; right: 20px; bottom: 20px; z-index: 40; display: flex; flex-direction: column; gap: 12px; }
#xrevamp-dock[hidden], #xrevamp-dock > [hidden] { display: none; }
/* X's frame clips what overflows it; the tooltip sits outside. */
#xrevamp-dock > div { overflow: visible; cursor: pointer; }
#xrevamp-dock button:hover::after {
  content: attr(aria-label); position: absolute; right: calc(100% + 8px); top: 50%; transform: translateY(-50%);
  padding: 4px 8px; border-radius: 16px; background: rgba(0, 0, 0, 0.8); color: #fff;
  font: 11px/12px TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; white-space: nowrap; pointer-events: none;
}
/* Search: X's own search box of the sidebar, with its recent searches and suggestions, shown in the
   middle of the window. The sidebar becomes the dimmed backdrop; the rest of it stays invisible.
   The class twice outweighs the masonry, which hides the sidebar. */
html.xrevamp-spotlight.xrevamp-spotlight ${SIDEBAR} {
  display: flex !important; position: fixed !important; inset: 0 !important; width: auto !important; max-width: none !important;
  height: auto !important; margin: 0 !important; padding: 0 !important; z-index: 1000 !important; background: rgba(0, 0, 0, 0.4);
}
html.xrevamp-spotlight.xrevamp-spotlight ${SIDEBAR} > * { visibility: hidden; }
html.xrevamp-spotlight.xrevamp-spotlight ${SIDEBAR} form[role="search"] {
  visibility: visible; position: fixed !important; top: 15vh; left: 50%; width: min(600px, 90vw); transform: translateX(-50%);
  background: Canvas; border-radius: 22px; /* X's box is see-through */
}
/* The box and the dropdown below it are one card: the box keeps its round top, the dropdown
   continues it with the same round bottom, a line between them. Its scroll bar squares its
   corners, so it is clipped to that shape. */
html.xrevamp-spotlight:has(${DROPDOWN}) ${SIDEBAR} form[role="search"],
html.xrevamp-spotlight:has(${DROPDOWN}) ${SIDEBAR} [data-slot="xds-combobox-input-group"] {
  border-radius: 22px 22px 0 0 !important; box-shadow: none !important; border-color: transparent !important;
}
html.xrevamp-spotlight ${DROPDOWN} {
  margin-top: -8px; border-radius: 0 0 22px 22px !important; clip-path: inset(0 round 0 0 22px 22px); box-shadow: none !important; background: Canvas !important;
  border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent);
}
/* Its positioner sits below the backdrop otherwise. */
html.xrevamp-spotlight :has(> ${DROPDOWN}) { z-index: 1001 !important; }
`

/** Back to top and refresh, at the bottom right of the timelines. */
export function installDock(store: Store, resume: Resume) {
  addStyle(CSS)
  const dock = document.createElement('div')
  dock.id = 'xrevamp-dock'
  const button = (icon: string, label: string, run: () => void) => {
    const frame = document.createElement('div')
    frame.dataset.closed = '' // X sizes its closed windows to a 52px circle
    const element = document.createElement('button')
    // currentColor, as X's own icons: the theme sets the button's text colour.
    element.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${icon}"/></svg>`
    element.setAttribute('aria-label', label)
    element.addEventListener('click', run)
    frame.append(element)
    dock.append(frame)
    return element
  }
  const root = document.documentElement
  let searchPath = ''
  let onFeed = false
  const closeSearch = () => {
    if (!root.classList.contains('xrevamp-spotlight')) return
    root.classList.remove('xrevamp-spotlight')
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  const search = button(SEARCH, t('search'), () => {
    if (root.classList.contains('xrevamp-spotlight')) return closeSearch()
    const input = document.querySelector<HTMLInputElement>(`${SIDEBAR} ${SEARCH_INPUT}`)
    // X shows no sidebar in a narrow window: its Explore page has the search box then.
    if (!input) return document.querySelector<HTMLElement>(`${NAV} a[href="/explore"]`)?.click()
    searchPath = location.pathname + location.search
    root.classList.add('xrevamp-spotlight')
    input.focus()
  })
  // A click anywhere but the box and its dropdown closes it. The search button closes it itself.
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null
    if (!target?.closest(`${SIDEBAR} form[role="search"], ${DROPDOWN}`) && !search.contains(target)) closeSearch()
  }, true)
  document.addEventListener('keydown', (event) => event.key === 'Escape' && closeSearch(), true)
  // Only the page moves: X asks for newer posts at the top as it always does, and shows its pill.
  const top = button(UP, t('backToTop'), () => scrollTo(0, 0))
  // shortcut: a reload of the page, X has no public way to load a timeline again; find X's own
  // refresh of a timeline if the reload feels slow.
  const refresh = button(REFRESH, t('refresh'), async () => {
    if (resume.keepsHere()) {
      await resume.clearHere()
      // X's router keeps the page's scroll position for a reload (sessionStorage): a cleared feed starts at the top.
      scrollTo(0, 0)
    }
    location.reload()
  })
  refresh.addEventListener('mouseenter', () => refresh.setAttribute('aria-label', t(resume.keepsHere() ? 'clearAndRefresh' : 'refresh')))

  const sync = () => {
    if (!document.body) return
    const column = document.querySelector(DOCK)
    const home = column ?? document.body
    if (dock.parentElement !== home) home.prepend(dock)
    // The Grok button is still there, only not shown, when Grok is hidden.
    const model = column?.querySelector(':scope > [data-slot="xds-dock-window"]')
    const launcher = model?.querySelector('[data-slot="xds-dock-launcher"]')
    for (const element of [search, top, refresh]) {
      if (model && element.parentElement!.className !== model.className) element.parentElement!.className = model.className
      if (launcher && element.className !== launcher.className) element.className = launcher.className
    }
    // A search or a picked suggestion opens another page.
    if (location.pathname + location.search !== searchPath) closeSearch()
    const kind = feedKind(pagePath())
    const values = store.get()
    // Over a feed (X's media viewer, X-Revamp's popup of a post) the buttons stay, under the dimming like X's.
    if (kind !== 'keep' && !root.classList.contains('xrevamp-sheet')) onFeed = kind !== null
    search.parentElement!.hidden = !values.dockSearch
    top.parentElement!.hidden = !values.dockTop
    refresh.parentElement!.hidden = !values.dockRefresh
    dock.hidden = !values.enabled || !onFeed || !(values.dockSearch || values.dockTop || values.dockRefresh)
  }
  onPageChange(sync)
  store.subscribe(sync)
}
