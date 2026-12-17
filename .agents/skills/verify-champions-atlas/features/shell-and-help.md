# Shell and Help

The frame around every page: the header, the bottom navigation, the first-run Help pop-up, remembering the last page, and the `/login` route.

## Sub-features

- Header: the "Champion's Atlas" brand link and the round `Help` button. In the browser nothing else sits in the header.
- Bottom navigation (label `Main`): three links, "Browse", "Saved", "Wishlist". The link for the current page is highlighted and carries `aria-current="page"`. The brand link and "Browse" go to the same address.
- Footer: a short fan-project, sprite-credit and usage-data-credit notice at the bottom of every page.
- Help pop-up ("How it works"): opens by itself on first launch, and from the `Help` button. It lists what Browse, Saved and Wishlist are for, then two collapsed sections, `Glossary` (Regulation, Possible custom rules, EVs, EV spreads, Nature, Atlas picks, Benchmarks, VP, In-game set, Replica code) and `About` (fan-project notice, "Everything you save stays on this device.", feedback address, version). `Close` dismisses it.
- Topic Help: the small `About …` question-mark buttons next to a term open the same pop-up showing only that term's text. They are covered where they live (regulation in `catalog-team-detail.md`, estimated spend in `browse-and-filters.md`, EVs and natures in `saved-team-editor.md`).
- Last-page restore: the app remembers the last Browse, Saved, Wishlist or team page and returns to it when opened on the bare address `/`.
- `/login`: in the browser it never shows a sign-in page, because sign-in is not set up (see Gotchas).
- Account menu (iPhone app only).
- Sign-in with Google (iPhone app only).
- Settings: battle format and notifications (iPhone app only).
- Sync, "Retry sync" and sync errors (iPhone app only).
- Account deletion (iPhone app only).
- Shared links from the iPhone share sheet and the "Shared links could not be read." notice (iPhone app only).
- In-game sets menu entry (iPhone app only; the page itself is in `in-game-sets.md`).

## How to get to it (user POV)

- Open the app: the header, bottom navigation and footer are on every page. On the first launch the Help pop-up opens over Browse.
- Tap the question-mark button in the top right to open Help again.
- Tap "Browse", "Saved" or "Wishlist" at the bottom to move between the three areas.
- Close the app and open it again: it returns to the page left last.

## Driving it in the browser

Start from the baseline in `README.md`, but stop after `tab.goto(`${url}/`)`: the first journey needs the Help pop-up still open.

- First launch: `tab.waitForText('How it works')` → the pop-up lists Browse, Saved and Wishlist with their one-line descriptions, `Glossary` and `About` are collapsed, and the heading "Explore teams" is visible dimmed behind it. Read `localStorage.getItem('champions-atlas:help-seen:v1')` → `1`.
- `aria/Close` → the pop-up is gone (wait for `dialog[open]` to disappear with `tab.waitForSelector('dialog[open]', { hidden: true })`; "Explore teams" is on the page even while the pop-up is open, so waiting on that text proves nothing) and Browse shows "Explore teams" with a team count and "Page 1 of N".
- `tab.reload()` → "Explore teams" shows and no pop-up opens (`document.querySelector('dialog[open]')` is `null`).
- `aria/Help` → the "How it works" pop-up opens. `aria/Glossary` → the section expands and shows, for example, "Stat points: 66 per Pokémon, up to 32 in one stat." under EVs and "Enter it under Replica Teams in the game to copy a team." under Replica code. `aria/About` → shows "Everything you save stays on this device." (no account text, because sign-in is off) and "Version <number>". `aria/Close` → the pop-up is gone.
- Navigation: click the bottom link `nav[aria-label="Main"] a[href="/saved"]` → URL `/saved`, "No saved teams yet", the "Saved" link highlighted. Click `nav[aria-label="Main"] a[href="/wishlist"]` → URL `/wishlist`, the "Wishlist" link highlighted. Click the "Browse" link (the first `a` in the same `nav`) → URL `/?browse=all`, "Explore teams", the "Browse" link highlighted. Screenshot each.
- Last-page restore: open Saved from the navigation, wait for "No saved teams yet" and about half a second more (the position is saved after a short delay), then `tab.goto(`${url}/`)` → the URL becomes `/saved` and the Saved page shows, not Browse.
- `/login`: `tab.goto(`${url}/login`)` with Wishlist as the last page → the URL becomes `/wishlist` and the Wishlist page shows; no "Sign in with Google" button appears. On empty storage the same address lands on `/` with Browse (and the first-launch Help pop-up).

## Gotchas

- `aria/Wishlist` is ambiguous on Browse: every team card has its own button named "Wishlist", and the first match is a card's button, so the click adds a team to the Wishlist instead of navigating. Use the `nav[aria-label="Main"] a[href=…]` selectors for the bottom links.
- The "Explore teams" heading is in the page behind the Help pop-up, so wait for the pop-up itself to close before screenshotting the closed state. Screenshots taken during the close or page fade look washed out; wait for the end state first.
- The Help pop-up opens on first load only. The flag `champions-atlas:help-seen:v1` is set the moment it opens, so a reload straight after never shows it again. The baseline reset clears it.
- The last page is saved to `champions-atlas:last-page:v1` shortly after the page settles. Leaving a page immediately after arriving can keep the previous value.
- The browser never starts Firebase (`initSync` returns unless the app runs natively), so no sign-in page, account menu or Settings exists here. `/login` redirects straight back into the app: to the remembered page, or to Browse on empty storage. The "Sign in with Google" page and the "Sign-in is not available in this build." text are in `src/routes/login/+page.svelte` but are not reachable in this setup.
- The bare address `/` returns to the last page visited. After the baseline reset it shows Browse; afterwards the "Browse" link goes to `/?browse=all`.
- Help's "About" text is "Everything you save stays on this device." here; with sign-in it reads "Your teams sync to your account. …", which only shows in the iPhone app.
