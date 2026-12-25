# Testing X-Revamp

Three layers, cheapest first. Run them in order: a failing layer makes the next one moot.

## 1. Unit tests

`pnpm test`. Pure logic only: lanes, timeline copies, file names, settings import. Blind to changes in X's page.

## 2. Self-check (`src/selftest.ts`)

X-Revamp's settings → **Troubleshooting** → X-Revamp self-check → Start. A new tab opens, goes through X by itself for about four minutes, and shows one table. Keep that tab in front: X stands still in a hidden one.

An agent's tab counts as hidden when its window is behind others, even if `document.visibilityState` says visible: the browser then draws a frame every few seconds, and the checks that keep the feed in place fail. CDP `Page.bringToFront` before the run, and again now and then, keeps it drawn.

For a scripted run, call `xrevampSelfTest()` in a fresh test tab; it uses that tab. The rows are in `xrevampSelfTestResults` at the end.

Each row is ✅ pass, ❌ fail with the page and the reason, or ⏭️ skipped on every page, with the reason.

- **Pages** (`STOPS` in `selftest-tour.ts`): Home, Home with a post's ··· menu open, Home with the navigation's More menu open, Following, the first pinned list, a profile, a post, an article's focus page, Explore, Search, the account's likes. Then two reloads for each timeline, for its history. No list page, as its address is the account's own: look at `masonryLists` by hand.
- **X's marks** (`NAV`, `POST`, `ACTIONS` …): the selectors of `x.ts` still find something. A ❌ here means X changed its page and X-Revamp needs an update.
- **Switches**: every one is tried off and then on, and must do its work both ways. They start from the defaults with nothing hidden, not from the user's settings.
- **Clicks**: the popups of text, photo and video posts, the feed staying in place, the share window and its choices, Ctrl + click on media, the settings window, the search popup, back to top, the narrow navigation, the pinned contents of an article, timeline history over a reload.
- **coverage**: ❌ names a switch that has neither a check nor a place in `PLAYBOOK`.

What it leaves alone (ADR-0001): it never likes, follows, posts, or picks an item of X's menus. Its tab never saves settings, keeps its own copies of the timelines, and puts back the Home tab and the recent searches that X remembers.

A new check goes into `selftest-checks.ts` when it only reads the page, or `selftest-tour.ts` when it clicks. It reuses the selector of the feature it checks, so a check and its feature break together. Click with `press()` where X-Revamp waits for the user's hand: it holds the feed in place until a pointer or key goes down.

On 2026-12-17, on X's TanStack list again: 97 passed, none failed, 19 skipped (`VIEWS` and `shareViews`: X shows no views on its cards). The rest of the skips as below.

On 2026-12-11: 101 passed (two of the timeline-history rows only on a second run: 20px off in the first), none failed, 14 skipped. No stop is a list page, for `masonryLists`; `hideJobsNav`, `hideMoneyNav` and `hideAnalyticsNav` are not offered to the account; `hidePrompts`, `hideGrokOffers`, `hideMorePosts`, `hideUnavailableQuotes` and `hideSideOther` depend on what X serves; the masonry of Home and Search hides the sidebar, so `hideSidePremium` and `hideSideFilters` need it off; `hideSubscribeButton` needs a window narrower than 640px; the favicon cannot be judged in a tab that the agent drives; `downloadExternal` is below.

## 3. By hand

What a script cannot do or judge. The agent does these in a fresh test tab, never the owner's own, and puts screenshots in `/tmp/x-revamp-ref/`.

Name the test tab `xrevamp-selftest-manual` first (in the page: `name = 'xrevamp-selftest-manual'; location.reload()`; a navigation the browser starts clears the name). Like the self-check's tab it saves no settings and keeps its own timeline history, so the owner's place on Home stays; it starts from the defaults with nothing hidden and no history, and no tour.

1. `downloadExternal` → on: a single file goes to the browser's download API, where a downloader extension may take it; off: the file is named by the template.
2. Share window → "Download PNG" saves `user-postid.png`, with images and fonts in it; "Copy image" pastes the same.
3. Share window of a video post → the seconds slider changes the frame.
4. Hover: `hoverPlay` and `mediaHoverPreview` after their delays; the article contents open under the pointer.
5. Settings → export shows JSON; importing the same JSON changes nothing.
6. Scroll Home five screens → no lane stays blank at the bottom; X's placeholders sit in the same columns.
7. Photo popup → it never shows full-window first, also in slow motion.
8. Dark theme → steps 2 and 4 again.
9. `debugLog` → on, scroll Home and open a popup: the log shows `start`, `list`, the clicks and the pages; the mark key (`debugMarkKey`, Alt/Option + Shift + M by default; a new one is pressed into its field) shows "X-Revamp ● MARK" and adds `MARK`; a card set to `display: none` on screen adds `hidden`. Off: nothing more is added. Clear the log after (`localStorage['xrevamp:debuglog']`), as the test tab shares it.

## 4. Reading a debug log

The owner turns on Troubleshooting → Record a debug log, reads until something goes wrong, presses the mark key, and hands over the file. Each line is a time, a type and its data (`debuglog.ts`):

- `start`, `page`, `state` (X-Revamp's classes on `<html>`), `list` (a list seen anew: its entries and lanes), `click`, `error`, `MARK`.
- `added`: entries X put in before ones it had, from place `at` on; the next page at the end is not logged.
- `removed`: entries X took out of its list. `hidden`: a card on screen that now has no height, with X-Revamp's marks on it (`retweet`, `promoted` …: a switch hid it late). `unmount`: a card on screen left the page while its entry stayed. `lane`: a card on screen changed lanes.
- `jump`: the page moved 40px or more with no wheel, key or touch of the user's in the 500ms before; `by` is the stack of the last `scrollTo`/`scrollBy` (X's file names, or the userscript's), or none when the page got shorter.
