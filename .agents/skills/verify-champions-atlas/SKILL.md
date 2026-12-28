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
const { start } = await import(
  `${process.cwd()}/.agents/skills/verify-champions-atlas/drive.mjs`
);
const tab = await start(browser, url);
await tab.reset();
```

- Always open the tab with `start`, never `browser.open`. It uses omp's own browser at iPhone size and accepts `confirm()` pop-ups. Its clicks, fills and waits allow 10 s for the control and let fades finish first. On a miss, the error lists the controls on screen.
- Start every feature file from the baseline in [features/README.md](features/README.md).
- Code edits arrive by hot reload. `tab.reload()` is the persistence round-trip.
- Static controls: `` `aria/<label>` `` or `` `#<id>` `` exactly as the feature file writes them. Controls whose label holds a name or a count: `tab.observe()`, then `tab.id(n)` on the element whose label matches.
- Bottom navigation: `tab.nav('Browse')`, `tab.nav('Saved')`, `tab.nav('Wishlist')`. Never select these links by `href`: the Browse and Saved addresses change with the last team opened.
- Wait with `waitForText`, `waitForSelector` or `waitForUrl`. After closing a pop-up: `tab.waitForSelector('dialog[open]', { hidden: true })`.

## Evidence

[features/README.md](features/README.md) holds the proof and skip reporting rules. Stamp the evidence folder in local time (`date +%Y%m%d-%H%M%S`). `tab.screenshot({ format: 'png' })` returns the path of a temporary PNG: copy it to `NN-<step>.png` in that folder. The final report lists the feature files and sub-features driven, the evidence paths, and what was not driven.

## Cleanup

Close the tab, then run `make verify-down` after the last drive and after every failed attempt. It stops only the server `up` started. `.verify/evidence/` and `.verify/dev.log` survive.

## Feature map

[features/README.md](features/README.md) indexes one file per feature area. Its Source map says which feature file a changed `.svelte` file is driven with (see When to run). Update the feature file matching a change in the same change when behavior, labels or ids move.

## Upkeep

Triggered by "audit the verify skill".

1. Fix the index: every feature file listed, every link resolves (`npm run feature-map`).
2. For each feature file, read the source it names and fix drift in sub-features, paths, labels and ids.
3. Drive every feature once live with the proof bar in [features/README.md](features/README.md).
4. Edit only this skill directory and `scripts/verify.sh`, never product code.
5. A behavior the app no longer has is either map drift (fix the map) or a product bug (report it; do not paper over it).

Report the outcome as one of `clean`, `changed`, or `blocked`, with the evidence paths.

## Gotchas

- On fresh storage the Help pop-up opens by itself and covers the page. The baseline closes it.
- A bare `/` reopens the last page visited. After the baseline reset it shows Browse; later, use the Browse link in the bottom navigation.
- "Wishlist", "Saved" and "Browse" name both a bottom navigation link and other controls (every team card has a Wishlist button). Use `tab.nav` for the navigation.
- `tab.id(n).click()` does not wait for fades. Call `tab.observe()` right before it, which does.
- Pop-ups are `<dialog>` elements: wait on `dialog[open]`, not `[role="dialog"]`. When one pop-up sits on another, closing the top one leaves a `dialog[open]`, so wait for a control in the lower one instead.
- Collapsed sections are `<summary>` elements, which `aria/` never matches. Click them by CSS.
- Notices disappear after about 3 s: wait for the text, then screenshot at once.
- `tab.waitFor` takes a selector string, not a function.
- An open saved or Wishlist team keeps its list in the page, hidden. CSS selectors can hit those hidden rows; `aria/` selectors and `tab.observe()` skip them.
