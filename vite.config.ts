import { defineConfig } from 'vite'
import monkey from 'vite-plugin-monkey'

// Tampermonkey checks the small meta file and downloads the script from the latest GitHub release.
const RELEASE = 'https://github.com/evan-hakuya/x-revamp/releases/latest/download'

export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'X-Revamp',
        namespace: 'https://github.com/evan-hakuya/x-revamp',
        description: 'Adjust the features and layout of x.com',
        license: 'MIT',
        match: ['https://x.com/*', 'https://twitter.com/*'],
        'run-at': 'document-start',
        // The script must run in the page context to reach X's React internals (ADR-0002). A grant
        // makes the manager wrap the script; "raw" keeps it in the page all the same.
        grant: ['GM_registerMenuCommand', 'GM_xmlhttpRequest', 'GM_download'],
        connect: ['pbs.twimg.com', 'video.twimg.com'],
        sandbox: 'raw',
        homepageURL: 'https://github.com/evan-hakuya/x-revamp',
        supportURL: 'https://github.com/evan-hakuya/x-revamp/issues',
        updateURL: `${RELEASE}/x-revamp.meta.js`,
        downloadURL: `${RELEASE}/x-revamp.user.js`,
      },
      build: { fileName: 'x-revamp.user.js', metaFileName: true },
    }),
  ],
})
