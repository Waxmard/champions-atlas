# Catalog team detail

The `/teams/<id>` page for one catalog team: its sets, Save, Wishlist, the published paste, copy actions, results and sources, and the way back to Browse.

## Sub-features

- Back bar: "Back to teams" returns to Browse with the filters and page the user left. Save, Wishlist and More actions sit in the same bar, each with a label under its icon ("Save", "Wishlist", "More"), and the bar stays on screen while scrolling.
- Header: the team name as the heading, a creator line ("By <creator>", "Shared by <channels>", or "By an unlisted creator"), a regulation badge (for example "Regulation M-C") with an "About regulations" help button, a result badge (for example "33rd"), and "Shared <date>".
- Regulation select (`aria/Regulation`): replaces the badge only when the team's regulation is unknown or was set by the user. Option "Regulation unknown" plus one option per legal regulation; after a choice, "Set by you" shows. Not reachable with the current catalog (see Gotchas).
- Save: the `aria/Save` button saves the team to Saved and opens it at `/saved?team=<saved id>`.
- Wishlist: a bookmark button with the visible label `Wishlist`, pressed state shown by `aria-pressed`, title "Add to Wishlist" or "Remove from Wishlist". Notices "Added to Wishlist." and "Removed from Wishlist.".
- More actions: `aria/More actions`, shown only when the team has a paste. Menu items "Copy team" (or "Copy published sets" when the paste is not a link) with the notice "Team paste copied." (or "Published sets copied."), and "Open original paste" (opens the link in a new tab; only for a paste link).
- Pokémon sets: a card per member. Tapping one opens a pop-up titled "<Pokémon> set" with item, ability, nature, EV spread and moves, closed with Close.
- Results & sources (`#results-heading`): one row per report with the event ("X link" when an X post names no event, "Event not listed" for other unnamed sources), the platform, the player count when known, and "Original source"; YouTube rows show the channel with "Watch on YouTube" or "View channel". A row for a tournament flagged for possible custom rules also shows the same warning icon button (`aria/About possible custom rules`) beside the event and a "Tournament rules" link beside "Original source". A line "Sheet entries: ..." follows when the team has sheet ids.
- Published paste text: `aria/Published paste text`, shown only when the team has a paste. Opens a pop-up with the same title, the paste notes when present, and the paste text; Close closes it.
- Error line: a red alert under the title block when Save or Wishlist cannot run, or "Copy unavailable. Select and copy the text in the field below." with a "Team text to copy" field when the clipboard is blocked. The same failure also shows as a notice, so it is visible while scrolled; a blocked copy reads "Copy unavailable. Select and copy the team text at the top of the page.".

## How to get to it (user POV)

- From Browse, tap a team card.
- From a saved team's Details pop-up, "View catalog details".
- Directly at `/teams/<id>`.

## Driving it in the browser

- Start on Browse (baseline). `aria/Filters` → tick "With EVs only" → `aria/Done` → URL `/?evs=1`; `aria/Next` → "Page 2 of N" and URL `/?page=2&evs=1`. Tap the first card (its name is the accessible name; read it from `tab.observe()`) → URL `/teams/<id>?page=2&evs=1`, heading is the team name, "Back to teams" is visible. Wait for `button[aria-label="Wishlist"]:not([disabled])` before acting.
- the "Back to teams" link → Browse with URL `/?page=2&evs=1`, the "With EVs only" chip, and "Page 2 of N" (same page and filter, not page 1).
- Wishlist on: `button[aria-label="Wishlist"]` (`aria/Wishlist` also matches the bottom navigation link, so use the CSS form) → notice "Added to Wishlist.", `aria-pressed="true"`, title "Remove from Wishlist". `tab.reload()` → the button is still pressed.
- Wishlist off: the same button → notice "Removed from Wishlist.", `aria-pressed="false"`, title "Add to Wishlist".
- Published paste text: `aria/Published paste text` → a pop-up titled "Published paste text" with the paste notes and the sets in paste format (lines like "Ability: ..." and "EVs: ..."); `aria/Close` → the pop-up is gone and the page is as before.
- More actions: `aria/More actions` → a menu with "Copy team" and "Open original paste"; choose "Copy team" (`text/Copy team`) → notice "Team paste copied." and `tab.clipboardRead()` returns the paste starting with the first Pokémon's set.
- Member pop-up: tap a card's "View full set for <Pokémon>" button (read the name from `tab.observe()`) → pop-up "<Pokémon> set" showing Held item, Ability, Nature, EV spread and Moves; `aria/Close` → gone.
- Results & sources: scroll `#results-heading` into view → the section shows the event name, "Original source", and the "Sheet entries: ..." line. Do not click "Original source" (external link).
- Save (do this last; it leaves the page): scroll to the last card (Save, Wishlist and More actions are still on screen), wait for Save to be enabled, `aria/Save` → URL becomes `/saved?team=<id>` and the saved team view opens with the team name. `tab.reload()` → the same saved team is still open.
- Replica code is absent here: open a team that has a rental code (for example `/teams/m-c-1c28663a353949b6`, read the code from the saved copy) → body text has no code and no "replica" text. `aria/Save`, then the "Details" button on the saved team → the pop-up shows "Original replica code" with the code and "Copy replica code"; click it → "Replica code copied." shows under the button.

## Gotchas

- Back to teams uses browser history only when the page was opened from a card in this session. Opened directly (no query in the URL), it still lands on Browse and Browse restores its last remembered filters and page (seen driving: `/?page=2&evs=1`).
- Save, Wishlist, and the member card buttons stay disabled until the page is ready; a click in that window does nothing. Wait for the enabled button.
- The saved id in `/saved?team=<id>` is a new UUID, not the catalog id in `/teams/<id>`.
- The rental (replica) code is not rendered on this page. It appears only after saving, under the saved team's Details pop-up, and in the Wishlist team view (see `wishlist.md`).
- The Regulation select shows only for a team whose regulation is "Unknown" or already set by the user. The current catalog has no such team: the "Regulation" group in Browse's Filters pop-up has no "Unknown" checkbox. It is not driven; with a catalog that has an unknown-regulation team, open it, choose a regulation, and expect "Set by you".
- A team without a paste shows no More actions menu and no "Published paste text" button; no such team was driven.
