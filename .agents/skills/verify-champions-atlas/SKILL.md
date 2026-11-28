---
name: verify-champions-atlas
description: Use only when the user asks to "verify", "smoke test", "show me a screenshot", or "audit the verify skill", normally once at the end of a branch: starts a dedicated dev server, drives the app in omp's browser at iPhone size, and captures evidence.
---

# Verify Champion's Atlas in the browser

## When to run

Only when the user asks, normally once at the end of a branch. Not after each change: driving one feature file takes 3 to 15 minutes. A change that moves behavior, labels or ids updates its feature file without driving and reports the UI as not driven.

The coverage set is every feature file the branch changed, or the full sweep when asked:

```bash
git diff --name-only "$(git merge-base origin/main HEAD)" -- .agents/skills/verify-champions-atlas/features
```

Drive all of them in one `make verify-up` session, then run `make verify-down`.

## Launch

Run `make verify-up` from the repo root. It starts `vite dev` on `http://127.0.0.1:5199` (log `.verify/dev.log`) and prints `URL=…`. Running it again while that server is healthy prints the URL and exits. Another port: `VERIFY_PORT=<port> make verify-up`.

The browser never starts Firebase. Sign-in, sync, the account menu, Settings (battle format, notifications), account deletion and shared links cannot be driven here: report each one touched by the change as not driven, with the iPhone steps that would check it. Never write app state by script to stand in for them.

## Drive

In a JavaScript `eval` cell:

```js
const url = 'http://127.0.0.1:5199';
const tab = await browser.open({ name: 'verify', app: 'own' });
await tab.emulate({ device: 'iPhone 15' });
await tab.setDialogs('accept');
```

- `app: 'own'` keeps the drive out of the user's Chrome.
- Start every feature file from the baseline in [features/README.md](features/README.md).
- Code edits arrive by hot reload. `tab.reload()` is the persistence round-trip.
- Static controls: `` `aria/<label>` `` or `` `#<id>` `` exactly as the feature file writes them. Controls whose label holds a name or a count: `tab.observe()`, then `tab.id(n)` on the element whose label matches.
- Wait with `waitForText`, `waitForSelector` or `waitForUrl`. No fixed sleeps.

## Evidence

[features/README.md](features/README.md) holds the proof and skip reporting rules. Evidence goes in `.verify/evidence/<YYYYMMDD-HHMMSS>-<feature>/`, stamped in local time (`date +%Y%m%d-%H%M%S`). `tab.screenshot({ format: 'png' })` returns the path of a temporary PNG: copy it to `NN-<step>.png` in that folder. The final report lists the feature files and sub-features driven, the evidence paths, and what was not driven.

## Cleanup

Close the tab, then run `make verify-down` after the last drive and after every failed attempt. It stops only the server `up` started. `.verify/evidence/` and `.verify/dev.log` survive.

## Feature map

[features/README.md](features/README.md) indexes one file per feature area. Update the file matching a change in the same change when behavior, labels or ids move, without driving; the files a branch changed are its coverage set (see When to run). `npm run feature-map` (also in `make ci` and the pre-commit hook) fails when a file is missing from the index or a written `` `aria/…` `` label or `` `#…` `` id is no longer in `src`.

## Upkeep

Triggered by "audit the verify skill".

1. Fix the index: every feature file listed, every link resolves (`npm run feature-map`).
2. For each feature file, read the source it names and fix drift in sub-features, paths, labels and ids.
3. Drive every feature once live with the proof bar in [features/README.md](features/README.md).
4. Edit only this skill directory and `scripts/verify.sh`, never product code.
5. A behavior the app no longer has is either map drift (fix the map) or a product bug (report it; do not paper over it).

Report the outcome as one of `clean`, `changed`, or `blocked`, with the evidence paths.

## Gotchas

- A click that opens a `confirm()` pop-up (delete, move, remove, reset, discard) hangs unless `tab.setDialogs('accept')` ran first.
- On fresh storage the Help pop-up opens by itself and covers the page. The baseline closes it.
- A bare `/` reopens the last page visited. After the baseline reset it shows Browse; later, use the Browse link in the bottom navigation.
- "Wishlist", "Saved" and "Browse" name both a bottom navigation link and other controls (every team card has a Wishlist button). Drive the navigation with `nav[aria-label="Main"] a[href="/wishlist"]` and its siblings.
- Pages and pop-ups fade in and out. A click during the fade can fail with "could not confirm the click reached the element", and a screenshot can catch a half-faded frame. Wait for the next control, or for `dialog[open]` to be hidden after closing a pop-up, then act; on that error, re-observe and click again.
- Pop-ups are `<dialog>` elements: wait on `dialog[open]`, not `[role="dialog"]`.
- Notices disappear after about 3 s: wait for the text, then screenshot at once.
- `tab.waitFor` takes a selector string, not a function.
- An open saved or Wishlist team keeps its list in the page, hidden. CSS selectors can hit those hidden rows; `aria/` selectors and `tab.observe()` skip them.
