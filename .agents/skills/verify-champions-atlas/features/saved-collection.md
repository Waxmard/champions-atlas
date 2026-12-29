# Saved collection

The Saved list at `/saved`: its empty state, rows, Favorites, sort, filters, reorder, Current team, delete, and move to Wishlist.

## Sub-features

- Empty state: "No saved teams yet" / "Choose Save on a team in Browse or Wishlist, or add a custom team." with `Browse teams` (opens `/?browse=all`) and `Add custom team`. When the other battle format holds teams, a hint says "To see your <format> teams, set Battle format to <Singles|Doubles> in Settings." (switching format is iPhone app only).
- List header: the heading "Saved", the `Add custom team` link beside the heading (opens `/saved/new`, covered in `saved-team-editor.md`), the Pokémon filter box ("Find a Pokémon…") with the Sort button, the `Favorites` toggle and the `Filters` button beside it (icons; the words are screen-reader-only at iPhone width), the live count "<N> matching doubles team(s)", and `Clear filters` at the end of the chip row once a filter is set.
- Row: team name, event line, six Pokémon, and a footer with a Current team toggle, the regulation and date, a Favorite star, and a delete (trash) button. The newest saved team is listed first.
- Open a team: a row opens its editor at `/saved?team=<id>` (see `saved-team-editor.md`); the editor has `Back to Saved`.
- Sort: the button is labelled `Sort Saved: <option>` and offers "Manual order" (default), "Recently saved" (newest saved team first; editing a team does not move it), "Win rate" and "VP spend". "VP spend" is disabled until an in-game set is recorded, and reads "VP spend (record an in-game set first)" while disabled. The choice is kept in `champions-atlas:saved-sort:v1`.
- Favorites: on by default. It shows only starred or current teams. The choice is kept in `champions-atlas:saved-favorites:v1`.
- Filters: the pop-up has "Regulation" checkboxes for the regulations of the saved teams (hidden when they all share one), "With EVs only", and item, ability and move pickers for each chosen Pokémon. The button shows a count of the choices. Regulation is kept in `champions-atlas:saved-regulations:v1` and With EVs only in `champions-atlas:saved-evs:v1`, apart from Wishlist's choices. `Clear filters` leaves Favorites alone.
- Reorder: each row except the current team has "Move <name> up" and "Move <name> down" buttons. Holding either for half a second opens a one-item menu, "Move to top" or "Move to bottom".
- Current team: the swords toggle pins one team to the top, shows as pressed, and records that team's in-game sets.
- Delete: the trash button in a row, or `More actions` → "Delete team" in the editor, asks "Delete “<name>” and its record?" and shows "Team deleted.".
- Move to Wishlist: `More actions` → "Move to Wishlist" in the editor asks "Move “<name>” to Wishlist?", opens `/wishlist`, and shows "Team moved to Wishlist.". Edited teams keep their edits; Browse does not treat an edited copy as a bookmark.
- Swipe row actions (left for delete): iPhone touch gesture, not driven here.

## How to get to it (user POV)

- Tap `Saved` in the bottom navigation.
- Tap `Save` on a team page in Browse, or `Save` on a Wishlist row (opens the editor; `Back to Saved` returns to the list).
- Tap `Back to Saved` in a saved team's editor.

## Driving it in the browser

Storage is empty after the baseline. Open the Saved tab.

- `aria/Saved` → URL `/saved`, heading text "No saved teams yet" with `aria/Browse teams` and `aria/Add custom team`.
- `aria/Browse teams` → URL `/?browse=all` and the heading "Explore teams".
- Save two teams: open the first card in Browse, `aria/Save` → URL `/saved?team=<id>`. Open the Browse tab link → that team's page; the "Back to teams" link → the card list. Open the second card (retry the click if the page is still moving), `aria/Save` → URL `/saved?team=<id>`. Then the `Back to Saved` link → `/saved`.
- Back on `/saved` with the default Favorites on → "0 matching doubles teams", "Turn off Favorites to reorder Saved." and "No favorite teams yet" with `aria/Show all`.
- `aria/Show all` → "2 matching doubles teams", both rows listed newest first, the `Favorites` toggle unpressed; `champions-atlas:saved-favorites:v1` reads `0`.
- `tab.reload()` → still "2 matching doubles teams", same order, `Favorites` still unpressed.
- Reorder: in `tab.observe()`, "Move <first team> down" on the first row → the rows swap, and the first row's "Move <name> up" and the last row's "Move <name> down" are disabled.
- `tab.reload()` → the swapped order is still there.
- Hold reorder: press and hold the first row's down button for about a second (`page.mouse.down()`, wait, then `up()` in `tab.run`) → a menu with "Move to bottom"; select it (from `tab.observe()`) → the first row moves to the end; after `tab.reload()` the order is kept.
- Favorite: the star on the second row (name `Favorite`, from `tab.observe()`) → `pressed=true`; `aria/Favorites` → "1 matching doubles team", only the starred row, and the hint "Turn off Favorites to reorder Saved.", with no Move buttons on the row.
- `aria/Favorites` again → "2 matching doubles teams", Favorites unpressed.
- Sort: the button named `Sort Saved: Manual order` (observe) opens a menu; "VP spend" is disabled on a fresh state. Choose "Win rate" → the button reads `Sort Saved: Win rate`, the hint "Switch to Manual order to reorder Saved." shows, and the Move buttons are gone; `champions-atlas:saved-sort:v1` reads `record` and the choice survives `tab.reload()`. Choose "Manual order" → the Move buttons return.
- Recently saved: with the older team moved above the newer one in Manual order, choose "Recently saved" → the newer team is first, the button reads `Sort Saved: Recently saved`, the Move buttons are gone, and `champions-atlas:saved-sort:v1` reads `recent`; `tab.reload()` → the same order and choice. Save a third team from Browse → it is first here and under "Manual order". Delete the third team and leave the sort on "Manual order". With a team on Wishlist, its sort menu has no "Recently saved".
- Pokémon filter: fill `aria/Add Pokémon filter` with a name from one team, pick the option → a chip "Remove <name>", "1 matching doubles team", and the hint "Clear filters to reorder Saved." with no Move buttons. Open Browse from the bottom navigation and come back to Saved → the chip and count hold, and `champions-atlas:saved-filters:v1` starts with `format=doubles&member=`. `aria/Clear filters` → both rows, Move buttons back.
- Regulation filter: with one `M-C` and one `M-D` team saved (check one regulation at a time in Browse's Filters, then save the first card) and Favorites off, open Filters (from `tab.observe()`), check `M-C`, `aria/Done` → "1 matching doubles team", a chip `Remove Regulation M-C`, the count 1 on the Filters button, no Move buttons, and "Remove the regulation filter to reorder Saved." `tab.reload()` → the chip and count hold; `champions-atlas:saved-regulations:v1` reads `reg=M-C` and `champions-atlas:wishlist-regulations:v1` is unchanged.
- With that filter on and no starred team, `aria/Favorites` → "No matching teams" and "Clear filters or turn off Favorites to see more teams."; `aria/Clear filters` → "No favorite teams yet". `aria/Favorites` again → both rows.
- With EVs only: turn it on in Filters, `aria/Done` → a chip `Remove With EVs only`, only teams with EVs on all six sets, and "Turn off With EVs only to reorder Saved."; the choice survives `tab.reload()`. `aria/Clear filters` → both rows.
- Item filter: add a Pokémon filter, open Filters → "Held item", "Ability" and "Move" pickers for that Pokémon; choosing an item only one team uses → "1 matching doubles team". `aria/Clear filters` → both rows.
- Current team: the swords toggle (name `Current team`, observe) on the second row → `pressed=true`, the notice "Recorded this team's in-game sets on this device.", that row moves to the top with no Move buttons, and the other row's Move buttons are both disabled. The current team's card has no "Estimated spend"; the other card has one. `tab.reload()` → the same row is still on top and pressed.
- With a set now recorded, the sort menu's "VP spend" is enabled; choosing it shows "Switch to Manual order to reorder Saved." and `champions-atlas:saved-sort:v1` reads `vp`. Choose "Manual order" again.
- Current team toggle on the pinned row again → `pressed=false`, and the earlier manual order returns.
- Delete from the editor: open a row, `aria/More actions`, then the menu item "Delete team" with `tab.setDialogs('accept')` → the notice "Team deleted.", URL `/saved`, and that row is gone from the list; still gone after `tab.reload()`.
- Move to Wishlist: open the remaining row, `aria/More actions`, then the menu item "Move to Wishlist" → URL `/wishlist`, the notice "Team moved to Wishlist.", and the team listed there; `aria/Saved` → "No saved teams yet".
- Delete from a row: on `/wishlist` tap the row's `aria/Save` (the team is back in Saved with the notice "Team moved to Saved."), tap the `Back to Saved` link, then the trash button in the row (name `Delete team`, observe) → the notice "Team deleted." and "No saved teams yet"; after `tab.reload()` the empty state is still there.
- Move an edited team: on Browse open a team page, `aria/Save`, then `aria/More actions` and the menu item "Team text" → change one item to another known item → `aria/Save team text` → "Team text saved.". `aria/More actions`, then the menu item "Move to Wishlist" → URL `/wishlist`, "Team moved to Wishlist.", the team listed; open it → the changed item shows on its card. Open that team's Browse page (`/teams/<id>`) → `button[aria-label="Wishlist"]` has `aria-pressed="false"`; `aria/Save` → the editor shows the original item, and `/wishlist` still lists the edited team. On `/wishlist` the edited row's `aria/Save` → "Team moved to Saved." and the editor shows the changed item.

## Gotchas

- Favorites is on by default, so a list with no starred teams shows "No favorite teams yet" until `Show all` or the `Favorites` toggle turns it off. The Favorites filter also keeps the current team (read from source).
- Reorder is not just disabled while sorting, filtering or Favorites is on: the Move buttons are not rendered, and a hint line names the fix. The current team has no Move buttons either, and the other rows cannot move above it.
- Turning on Current team also records that team's in-game sets, which enables "VP spend" in the sort menu.
- The Browse tab link opens the last team page you visited, not the card list; use "Back to teams" on that page to reach the list. A bare Browse load with no visited team page goes to `/?browse=all`.
- The count line says "doubles" because the browser stays on the default battle format; the Settings switch is iPhone app only, so the Singles list is not driven.
