# X-Revamp

A userscript that turns the x.com timeline into a masonry feed with RedNote-style popups, and brings back classic Twitter.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open [x-revamp.user.js](https://github.com/evan-hakuya/x-revamp/releases/latest/download/x-revamp.user.js) and click Install.

Tampermonkey checks for updates on its own. Settings are under **X-Revamp** in the X navigation, or in the Tampermonkey menu.

## Release

```sh
pnpm version patch   # or minor; updates package.json, commits, and tags vX.Y.Z
git push --follow-tags
```

The tag starts `.github/workflows/release.yml`: it tests, builds, and attaches `x-revamp.user.js` and `x-revamp.meta.js` to a GitHub release.
