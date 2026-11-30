---
name: verify-champions-atlas
description: Use once after the last edit of a task that changed a .svelte file under src/lib/components or src/routes, or for "verify", "smoke test", "show me a screenshot", or "audit the verify skill": starts a dedicated dev server, drives the scoped feature journeys in omp's browser at iPhone size, and captures evidence.
---

# Verify Champion's Atlas in the browser

## When to run

Once per task, after the last edit and after the task's checks pass (`npm run check && npm run typecheck`, or `make ci`), when the task changed a `.svelte` file under `src/lib/components/` or `src/routes/`. Never after each edit. Tasks that changed only `.ts`, `.css`, data scripts, tests or docs skip it, as do minor styling tweaks and single-line fixes.

Scope of that run:

1. Look up each changed `.svelte` file in the Source map in [features/README.md](features/README.md).
2. Drive at most two feature files: the ones the most changed files map to, ties broken by Index order.
3. In each, drive only the drive bullets for the controls the task changed, plus the earlier bullets that create the state they need (a saved team, a Wishlist entry).
4. Report every other mapped feature file and every skipped bullet as not driven.

Drive both files in one `make verify-up` session, then run `make verify-down`.

When a drive bullet fails, read the source for that control before changing anything. If the app does what the task intended and the bullet is out of date, fix the bullet and drive it once more. If the app is wrong, fix the app, rerun the task's checks, and drive that bullet once more. If it still fails, stop, run `make verify-down`, and report the failure with its evidence path.

The full sweep (every feature file, in Index order) runs only when the user asks, normally at the end of a branch.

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

[features/README.md](features/README.md) indexes one file per feature area. Its Source map says which feature file a changed `.svelte` file is driven with (see When to run). Update the feature file matching a change in the same change when behavior, labels or ids move. `npm run feature-map` (also in `make ci` and the pre-commit hook) fails when a file is missing from the index, a `.svelte` file under `src/lib/components/` or `src/routes/` is missing from the Source map, or a written `` `aria/…` `` label or `` `#…` `` id is no longer in `src`.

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
