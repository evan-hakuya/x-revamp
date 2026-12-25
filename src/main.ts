import { installCaptions } from './captions.ts'
import { installFilters } from './filters.ts'
import { installHoverPlay } from './hoverplay.ts'
import { installMediaDownload } from './media-download.ts'
import { installMediaPreview } from './media-preview.ts'
import { installPanel } from './panel.ts'
import { installMasonry } from './masonry.ts'
import { installOverlay } from './overlay.ts'
import { installResume } from './resume.ts'
import { installDock } from './dock.ts'
import { installNavToggle } from './navtoggle.ts'
import { installShareImage } from './share-image.ts'
import { installPageToc } from './toc.ts'
import { installSelfTest, selfTestStore } from './selftest.ts'
import { installDebugLog } from './debuglog.ts'
import { createStore } from './settings.ts'
import { installTweaks } from './tweaks.ts'
import { isSelfTestTab, keepRootClasses } from './page.ts'

const store = isSelfTestTab() ? selfTestStore() : createStore(localStorage)
keepRootClasses(() => store.get().enabled)
// First: X's first timeline request can come as soon as its code runs.
const resume = installResume(store)

// Every X-Revamp style rule is scoped under this class, so the master switch restores the original X.
store.subscribe((values) => document.documentElement.classList.toggle('xrevamp-on', values.enabled))

const masonry = installMasonry(store)
const preview = installMediaPreview(store)
installOverlay(store, masonry.isReadingPositionReady)
installHoverPlay(store, preview)
installTweaks(store)
installCaptions()
installFilters(store)
const selfTest = installSelfTest(store, masonry.isBroken, resume)
installPanel(store, () => (masonry.isBroken() ? 'masonryBroken' : null), resume, { log: installDebugLog(store), selfTest })
installDock(store, resume)
installNavToggle(store)
installShareImage(store)
installMediaDownload(store)
installPageToc(store)
