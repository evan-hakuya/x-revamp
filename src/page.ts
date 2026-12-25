const listeners: (() => void)[] = []
let queued = false

// The page's own window: with grants the userscript manager hands out a proxy.
declare const unsafeWindow: Window | undefined
export const pageWindow = () => (typeof unsafeWindow === 'object' ? unsafeWindow : window)

/**
 * The name of the tab that the self-check runs in. A tab keeps its name over reloads. A tab named
 * with `-manual` after it is kept apart the same way, without the tour: for tests by hand.
 */
export const SELF_TEST_TAB = 'xrevamp-selftest'
export const isSelfTestTab = () => pageWindow().name.startsWith(SELF_TEST_TAB)

/** Runs every page listener on the next frame. Many calls in one frame run them once. */
export function queuePageCheck() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    for (const listener of listeners) listener()
  })
}

/** Calls `listener` after X changes the page. X is a single-page app, so this is the only signal. */
export function onPageChange(listener: () => void) {
  if (!listeners.length) new MutationObserver(queuePageCheck).observe(document, { childList: true, subtree: true })
  listeners.push(listener)
}

export function addStyle(css: string) {
  // <head> may not exist yet at document-start.
  document.documentElement.append(Object.assign(document.createElement('style'), { textContent: css }))
}

/**
 * X writes <html>'s whole class when its app starts, which drops every X-Revamp class. While X-Revamp is
 * on it never removes all of its own at once, so a change that leaves none of them puts them back.
 */
export function keepRootClasses(on: () => boolean) {
  const root = document.documentElement
  const ours = (value: string | null) => (value ?? '').split(/\s+/).filter((name) => name.startsWith('xrevamp-'))
  new MutationObserver((records) => {
    if (!on() || ours(root.className).length) return
    const lost = ours(records[0]!.oldValue)
    if (lost.length) root.classList.add(...lost)
  }).observe(root, { attributes: true, attributeFilter: ['class'], attributeOldValue: true })
}
