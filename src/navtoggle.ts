import { t } from './i18n.ts'
import { addStyle, onPageChange } from './page.ts'
import type { Store } from './settings.ts'
import { RAIL } from './x.ts'

// Two chevrons, drawn on X's 24 × 24 grid; mirrored when the navigation is narrow.
const CHEVRONS = 'M18.41 7.41 17 6l-6 6 6 6 1.41-1.41L13.83 12zM12.41 7.41 11 6l-6 6 6 6 1.41-1.41L6.83 12z'

// X draws its navigation narrow or wide from one variable, 0 or 1: the rail's width, the labels and
// the Post button all follow it, and the content takes the room the rail gives up.
const CSS = `
.xrevamp-nav-toggle {
  position: absolute; top: 8px; right: 4px; z-index: 1; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; background: transparent; color: inherit; cursor: pointer; opacity: 0.6;
}
.xrevamp-nav-toggle:hover { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
.xrevamp-nav-toggle[hidden] { display: none; }
.xrevamp-nav-toggle svg { width: 20px; height: 20px; fill: currentColor; }
/* The narrow rail has no room beside the logo: the button gets a row of its own above it. */
html.xrevamp-nav-narrow .xrevamp-nav-toggle { top: 4px; right: 18px; }
html.xrevamp-nav-narrow ${RAIL} { --x-sidebar-expanded: 0 !important; padding-top: 40px; }
html.xrevamp-nav-narrow .xrevamp-nav-toggle svg { transform: scaleX(-1); }
`

/** A button at the top right of the navigation that switches it between icons and full items. */
export function installNavToggle(store: Store) {
  addStyle(CSS)
  const root = document.documentElement
  const button = document.createElement('button')
  button.className = 'xrevamp-nav-toggle'
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CHEVRONS}"/></svg>`
  button.addEventListener('click', () => store.set('navNarrow', !store.get().navNarrow))

  const sync = () => {
    const values = store.get()
    const narrow = values.enabled && values.navNarrow
    root.classList.toggle('xrevamp-nav-narrow', narrow)
    button.setAttribute('aria-label', t(narrow ? 'expandNav' : 'collapseNav'))
    button.title = button.getAttribute('aria-label')!
    const rail = document.querySelector(RAIL)
    if (!rail) return
    if (button.parentElement !== rail) rail.prepend(button)
    // Where X draws the narrow navigation itself (a small window, Chat) there is nothing to switch.
    button.hidden = !values.enabled || (!narrow && getComputedStyle(rail).getPropertyValue('--x-sidebar-expanded').trim() === '0')
  }
  onPageChange(sync)
  store.subscribe(sync)
}
