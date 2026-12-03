# Browse and filters

Browse (`/`): team cards, the Pokémon picker and chips, the Filters pop-up, sort, paging, and the per-card Wishlist button.

## Sub-features

- Team list: heading "Explore teams", a live count (`<N> doubles teams`, or `1 doubles team`), and six team cards per page. Each card links to the team page (see `catalog-team-detail.md`).
- Pokémon picker: the combobox `Add Pokémon filter` (placeholder "Find a Pokémon…") lists Pokémon as you type. Choosing one adds a chip and the URL gains `member`. After six it is disabled and reads "Six Pokémon selected".
- Chips: one per Pokémon (button `Remove <Pokémon>`) and one per switched-on toggle (`Remove New teams only`, `Remove Regulation M-D`, `Remove With EVs only`).
- Filters pop-up (title "Filters"): opens from the `Filters` button, which shows a number badge counting held item, ability and move constraints plus switched-on toggles. It holds the toggles, a "Regulation" group and, for each chosen Pokémon, a group with a `Remove <Pokémon>` button and the selects "Held item" (`Any item`), "Ability" (`Any ability`) and "Move" (`Any move`). With no Pokémon chosen it says "Close this pop-up and choose a Pokémon to filter by its item, ability, or move." `Done` closes it.
- Toggles: "New teams only" (URL key `new`), "With EVs only" (`evs`, with a help button "About the With EVs filter" that opens the "EV spreads" Help topic).
- Regulation: a "Regulation" group with one checkbox per regulation that has teams in the list, newest first, "Unknown" last and only when such teams exist. Any number can be on; none on means every regulation. URL key `reg`, once per chosen regulation. Each chosen one is a chip (`Remove Regulation M-D`). With exactly one chosen, cards leave out their regulation line.
- Pager: `First`, `Previous`, "Page N of M" and `Next`, shown only when there is more than one page; URL key `page`. The N is a text field (`Go to page`, number keypad): typing a page and leaving the field jumps there. A number past the end goes to the last page; anything that is not a number puts the current page back.
- Sort: a button labelled `Sort teams: <current option>` opens a menu with "Best results" (default) and "VP spend" (URL `sort=vp`).
- Card Wishlist button: toggles the team in the Wishlist, with the notices "Added to Wishlist." and "Removed from Wishlist.".
- Clear filters: `Clear filters` removes every Pokémon, item, ability, move and toggle and goes back to the plain `/` URL.
- Empty and error states: "No matching teams" with a reason line and a second `Clear filters` button; "Invalid filter link" for a malformed `member` value.
- Remembered filters: the filters, page and sort are saved on the device and come back when Browse is opened from the navigation.
- Signed-in, battle-format and notification settings that change the list (iPhone app only).

## How to get to it (user POV)

- Browse is the first tab and the app's default page. The `Browse` tab in the bottom navigation and the app name at the top return to it.
- From a team page, `Back to teams` returns here with the same filters.
- A link with filters in the query string (`/?member=…&evs=1`) opens Browse already filtered.

## Driving it in the browser

Start from the baseline in `README.md`. Screenshots go in `.verify/evidence/<YYYYMMDD-HHMMSS>-browse-and-filters/` as `NN-<step>.png`.

- Fresh baseline, `tab.observe()` → the heading "Explore teams", a count such as `2139 doubles teams`, six cards, no `Clear filters` button, and a pager whose `aria/Go to page` field holds 1, followed by "of 357". Both numbers depend on the bundled catalog, so read them rather than hard-coding them.
- Add a Pokémon filter: click `aria/Add Pokémon filter`, type `Garchomp`, wait for the option, press Enter in the field (`tab.press('Enter', { selector: 'aria/Add Pokémon filter' })`) → a chip `Remove Garchomp` appears, the count drops (648 when driven), a `Clear filters` button appears, and the URL gains `member=` with `Garchomp` in it.
- Held item, ability and move: with a chip present, click the `Filters` button, then drive the three selects with `tab.select` using the select ids read from `tab.evaluate(() => [...document.querySelectorAll('select')].map((s) => s.id))` (the ids are generated, not written in source). Choose an item such as `Life Orb` → the URL `member` value carries it and the count drops further (225 for Garchomp with Life Orb). Choosing an ability and a move too can reach "0 doubles teams" and the "No matching teams" card. Set ability and move back to `Any ability` and `Any move`, click `aria/Done` → the badge on the Filters button reads 1 and the chip's screen-reader text says ", 1 constraint".
- Remove a chip: from `tab.observe()` click the chip's remove button (named `Remove Garchomp`; with the pop-up closed only the chip has it) → the chip disappears, `member` leaves the URL, and the count returns to the full total.
- Regulation: open Filters and, from `tab.observe()`, check the checkbox named `M-D` in the "Regulation" group → the URL becomes `/?reg=M-D`; after `aria/Done` a chip `Remove Regulation M-D` shows, the count drops, and no card shows a regulation line. Open Filters again and check `M-C` too → the URL is `/?reg=M-D&reg=M-C`, two chips show, the count rises, and cards show their regulation again. `tab.reload()` → the same URL, chips and count. Remove the `M-C` chip from `tab.observe()` → the URL is `/?reg=M-D` again.
- With EVs only: `tab.check('aria/With EVs only')` in the pop-up → the URL gains `evs=1`, the chip `With EVs only` shows, and the count drops (1545 when driven). `tab.reload()` → still on. `aria/About the With EVs filter` → a Help pop-up titled "EV spreads" opens over the Filters pop-up; its `aria/Close` button returns to Filters.
- New teams only: `tab.check('aria/New teams only')` → the URL becomes `/?new=1`, the count narrows (74 when driven), and the line "Added in the latest update" is not shown (it only appears when the toggle is off and a visible card is new).
- Page: with more than one page, `tab.click('aria/Next')` → `tab.value('aria/Go to page')` is 2, "of N" follows the field, and the URL gains `page=2`. `tab.reload()` → still 2. `tab.click('aria/Previous')` → 1 and `page` leaves the URL. On page 1 `Previous` and `First` are disabled. `tab.fill('aria/Go to page', '5')` then `tab.press('Enter', { selector: 'aria/Go to page' })` → the field holds 5, the URL has `page=5`, and six different cards show. `tab.click('aria/First')` → 1 and `page` leaves the URL. Fill `99999` and press Enter → the field holds the last page N, the URL has `page=N`, and `Next` is disabled. Fill `abc` and press Enter → the field goes back to N and the URL is unchanged.
- Card Wishlist: with Wishlist empty, find the first card's `Wishlist` button from `tab.observe()` (every card has one, so the plain label is ambiguous; its CSS class is `.catalog-wishlist-button`) and click it → the notice "Added to Wishlist." shows for a few seconds, and the button reads pressed (`aria-pressed="true"`, title "Remove from Wishlist", filled bookmark icon). `tab.reload()` → the same card's button is still pressed. Click it again after the notice fades → "Removed from Wishlist." and the button is unpressed with title "Add to Wishlist".
- Sort while VP spend is unavailable: click the button named `Sort teams: Best results` (from `tab.observe()`; the label holds the current option) → the menu shows "Best results" checked and "VP spend" disabled, and clicking "VP spend" leaves the URL unchanged.
- Enable VP spend: open a card, `Save` on the team page, and on the saved team click `Record all in-game sets` → the notice "Recorded this team's in-game sets on this device." (details in `in-game-sets.md`). Return to Browse and open the sort menu → "VP spend" is now enabled. Click it → the URL becomes `/?sort=vp`, the button is named `Sort teams: VP spend`, and the first six cards differ from the default order (their spend runs 0, 755, 2,855, 3,475… when driven). `tab.reload()` → still sorted by VP spend. Choose "Best results" → `sort` leaves the URL.
- Invalid link: `tab.goto(`${url}/?member=bad`)` → the "Invalid filter link" card with "This filter link is invalid. Clear filters to start again." and a count of 0. `tab.click('aria/Clear filters')` (two buttons match, in the header and in the card; the first is used) → the URL is `/` and all teams are back.
- Clear filters: add a Pokémon chip (for example `Incineroar`) and turn on With EVs only → the URL has both `member` and `evs=1`, two chips show. Click `aria/Clear filters` → the chips and the badge are gone, the URL is `/` with no query, the `Clear filters` button is gone, the full count is back, and `localStorage['champions-atlas:browse:v1']` reads as an empty string. `tab.reload()` → the same plain state.
- Remembered filters: set a filter (for example New teams only), click the bottom `aria/Saved` tab and then the `aria/Browse` tab → Browse returns with the same filter in the URL and the same count.

## Gotchas

- The first-run Help pop-up covers the page; close it with `aria/Close` before the first click.
- The `Filters` button has the visible text "Filters" only on wide screens; at iPhone width the word is screen-reader-only. Its accessible name becomes "Filters 1", "Filters 3" and so on once a constraint or toggle is on, so `aria/Filters` only matches with nothing on. Use `tab.observe()` and take the button whose name starts with "Filters".
- When no team matches, two `Clear filters` buttons are on screen (header and empty card), so the label is ambiguous; `tab.click('aria/Clear filters')` takes the first.
- The `Wishlist` button exists once per card and the bottom navigation also has a `Wishlist` tab. Use `.catalog-wishlist-button` or `tab.observe()`.
- "New teams only" is rendered only when the catalog has fresh teams or the toggle is already on. It showed in the bundled catalog when driven (74 new teams); report it as not driven if a later catalog has none.
- "VP spend" is disabled until `champions-atlas:current-sets:v1` holds at least one recorded set, so on fresh storage it cannot be chosen. A team's cards show `Estimated spend` from the recorded sets afterwards. Under a team's set list, `aria/About estimated spend` opens the "VP" pop-up, whose text ends "Details a team leaves out are priced from the most common catalog set.", with a "Cost by Pokémon" list: one row per Pokémon with its VP and one line saying what makes it up; a Pokémon with no recorded set reads "1,500 VP" with "No in-game set recorded, estimated at 1,500 VP". No row mentions missing details. The six values sum to the shown total, and no note lines sit under the grid.
- The Filters badge counts item, ability and move constraints and switched-on toggles. A Pokémon chip with no constraint does not add to it.
- A bare `/` can go back to the last page visited; open Browse from the navigation to get the saved filters. Filters in the URL always win over the saved ones.
- The Wishlist notice is a toast that fades after about three seconds and overlaps the pager while it shows; wait on its text straight after the click.
- Switching between Doubles and Singles (the count reads `<N> doubles teams` or `singles teams`) is only possible from the signed-in Settings pop-up (iPhone app only), so every journey here runs in Doubles.
- The pager's page number is the value of a text field, not page text, so waiting on "Page 2 of" never matches. Wait on the URL and read `tab.value('aria/Go to page')`.
