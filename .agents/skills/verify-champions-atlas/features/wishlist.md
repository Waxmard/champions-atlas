# Wishlist

The Wishlist page (`/wishlist`): bookmarked teams, the empty state, adding a team from a Poképaste link, the Wishlist team view, and removing a team.

## Sub-features

- Empty state: with no teams, the page shows "No teams in Wishlist yet" / "Choose Wishlist on a team in Browse, or add a Poképaste." with a "Browse teams" button and an "Add a Poképaste" button.
- List: the heading "Wishlist" with `aria/More actions`, which shows the label "More", beside it (menu: "Add a Poképaste"), then one card per team, newest first, under a "<N> matching doubles teams" count (`1 matching doubles team` for one). Each card has Save, a remove button (`Remove from Wishlist`), and, with two or more teams, up and down buttons labelled `Move <title> up` / `Move <title> down`. `Clear filters`, at the end of the chip row, removes the Pokémon, regulation, With EVs and In-game sets chips together.
- Add from Browse: the Wishlist button on a Browse card adds the team (see `browse-and-filters.md` and `catalog-team-detail.md`).
- Poképaste import: "Add a Poképaste" opens a form (URL gains `#import-pokepaste`) with the field "Poképaste link or ID", "Import to Wishlist", and "Close import". Wishlist feedback: "Added to Wishlist.", "Already in Wishlist.", or an error. An edited copy moved to Wishlist from Saved does not count: importing its link adds the original ("Added to Wishlist."), and only a further import says "Already in Wishlist.".
- Wishlist team view (`/wishlist?team=<id>`): a back bar that stays on screen while scrolling, with "Back to Wishlist", Save and `aria/More actions` (menu: "Copy team text", "Remove from Wishlist"), the last two showing the labels "Save" and "More", then the team title, six set cards, a full-set pop-up per Pokémon, and an "Original evidence" section with "Open original paste". Each card's controller button works as on a Saved team (see `in-game-sets.md`); the cards have no "More actions for <Pokémon>" button. The choice stays with the team when it moves to Saved. When the clipboard is blocked, "Copy team text" shows the notice "Copy unavailable. Select and copy the team text at the top of the page." and a "Team text to copy" field above the cards.
- Remove: from a card or from the team view, after a confirm pop-up, "Removed from Wishlist.".
- Regulation filter: the Filters pop-up has the same "Regulation" checkboxes as Browse, listing the regulations of the teams in the Wishlist (hidden when they all share one). The choice is saved on the device and comes back after a reload.
- In-game sets filter: the Filters pop-up on this page (not on Saved or Browse) has "In-game sets only". It lists only teams where all six Pokémon have an in-game set, and is kept in `champions-atlas:wishlist-in-game:v1`. While it is on, a line under the count, "<N> Pokémon without in-game sets", opens the pop-up "Without in-game sets": the missing Pokémon of the teams the other filters leave, the ones on the most teams first. "Add" on a row adds the Pokémon's common set without an item and opens its editor; `Cancel` there removes the set again, `Done` keeps it. A Commander Tatsugiri beside Dondozo on a doubles team needs its own form: the row names that form and "Add" records it (matching covered by `test/in-game-set-editing.test.mjs`).
- Pokémon filter memory: the Pokémon chips are saved on the device and come back after leaving the page or a reload. Switching Battle format clears them (iPhone app only).
- Save moves a team to Saved (covered in `saved-collection.md`). Filters, Sort and "With EVs only" on this page are the same controls as on Browse and Saved and are not covered here.
- Shared video picker, shared-link recovery and Poképaste/YouTube share intake ("Share → Champion's Atlas") (iPhone app only).
- Hint "To see your … teams, set Battle format to … in Settings" (the Battle format switch in Settings is iPhone app only).

## How to get to it (user POV)

- Wishlist in the bottom navigation.
- The Wishlist button on a team card in Browse, or on a catalog team page, adds a team; the Wishlist page then lists it.
- A card in the list opens the team view; "Back to Wishlist" returns to the list.

## Driving it in the browser

Start from the baseline in `README.md`. Every pop-up `confirm()` is accepted by `tab.setDialogs('accept')`.

- Wishlist link in the bottom navigation (not the Wishlist button on a card; both are named "Wishlist", so use `tab.observe()` and pick the link) → URL `${url}/wishlist` and the page shows "No teams in Wishlist yet", "Browse teams" and "Add a Poképaste".
- `aria/Browse teams` → URL `${url}/?browse=all` and the heading "Explore teams".
- On the first Browse card, the Wishlist button (from `tab.observe()`: button named "Wishlist" with description "Add to Wishlist") → a notice "Added to Wishlist." and the button is pressed (description "Remove from Wishlist").
- Wishlist link in the bottom navigation → the page lists that card under "1 matching doubles team"; `tab.reload()` → still listed.
- `aria/More actions`, then Escape → the menu closes and focus is back on `#wishlist-actions`.
- `aria/More actions`, then the menu item "Add a Poképaste" → URL ends `#import-pokepaste`, the form shows with "Poképaste link or ID" (`#pokepaste-link`, focused), "Import to Wishlist", "Close import", and "Legality remains unverified.".
- `tab.fill('#pokepaste-link', 'not a link')`, then `aria/Import to Wishlist` → `#wishlist-error` shows "Enter a Poképaste link or 16-character paste ID."; nothing is added and the count stays at 1.
- Type any character into `#pokepaste-link` → `#wishlist-error` is gone.
- Valid import: `tab.fill('#pokepaste-link', 'b086bae89864a619')` (a pokepast.es paste that is not in the catalog; see Gotchas), then `aria/Import to Wishlist` → notice "Added to Wishlist." and the count reads "2 matching doubles teams" with the imported team (titled "PokeBros Winner" when driven) above the first one.
- `aria/Import to Wishlist` again with the same text → notice "Already in Wishlist." and the count stays at 2.
- `aria/Close import` → URL is `${url}/wishlist` without the hash, the form is gone, and focus is on `#wishlist-actions` ("More actions"); `tab.reload()` → both teams are still listed.
- Reorder: the button "Move PokeBros Winner down" (by `tab.observe()`) → the two cards swap and the other card is first; `tab.reload()` → the new order holds.
- Click the imported team's title link (by `tab.observe()`) → URL `${url}/wishlist?team=<id>`, the page shows Save and "More actions" in the back bar, the title, six set cards and "Original evidence" with "Original regulation" and "Open original paste" (its link goes to `https://pokepast.es/b086bae89864a619`).
- `aria/More actions`, then the menu item "Copy team text" → notice "Team text copied.". Scroll to the last card → "Back to Wishlist", Save and "More actions" are still on screen.
- The "View full set for Sneasler" button (by `tab.observe()`) → a pop-up titled "Sneasler set" with the held item, ability, nature, EV spread and moves; `aria/Close` → the pop-up is gone.
- Link "Back to Wishlist" (by `tab.observe()`) → URL `${url}/wishlist` and both cards are listed.
- Open the imported team again, then `aria/More actions` and the menu item "Remove from Wishlist" → notice "Removed from Wishlist.", URL is `${url}/wishlist`, only the first card is left; `tab.reload()` → still only that card.
- The remaining card's remove button (the only button named "Remove from Wishlist" on the page) → "No teams in Wishlist yet" shows again; `tab.reload()` → still empty.
- Regulation filter: in Browse open Filters, check `M-C` in the "Regulation" group (from `tab.observe()`), `aria/Done`, and click the first card's Wishlist button; then switch the checkboxes to `M-D` only and click the first card's Wishlist button. Open Wishlist → "2 matching doubles teams". Open Filters, check `M-C`, `aria/Done` → "1 matching doubles team", a chip `Remove Regulation M-C`, no move buttons, and the line "Remove the regulation filter to reorder Wishlist." `tab.reload()` → the chip and count hold, and `localStorage['champions-atlas:wishlist-regulations:v1']` reads `reg=M-C`. Remove the chip from `tab.observe()` → both teams show and the stored value is an empty string.
- Pokémon filter memory: with two teams in the Wishlist (click the Wishlist button on the first two Browse cards) → "2 matching doubles teams". Fill `aria/Add Pokémon filter` with a Pokémon only one of the two teams has and pick the option → a chip "Remove <name>" and "1 matching doubles team". The Browse link in the bottom navigation, then the Wishlist link → the chip and count hold, and `localStorage['champions-atlas:wishlist-filters:v1']` starts with `format=doubles&member=`. `tab.reload()` → the chip and count hold. `aria/Clear filters` → "2 matching doubles teams" and the stored value is `format=doubles`; leave and return → still no chip.
- In-game sets filter (fresh storage): click the Wishlist button on the first two Browse cards and open Wishlist. Open Filters, `tab.check('aria/In-game sets only')`, `aria/Done` → "0 matching doubles teams", a chip "Remove In-game sets only", a button "<N> Pokémon without in-game sets", "Turn off In-game sets only to reorder Wishlist." and "Add in-game sets or clear filters to see more teams." `tab.reload()` → the same.
- Click that button → the pop-up "Without in-game sets" lists N Pokémon; any Pokémon on both teams reads "2 teams" and comes first, and a Mega shows under its base name.
- Click a row's "Add an in-game set for <P>" button → the editor "Edit in-game <P> set" opens over the pop-up; `aria/Cancel` → the notice "Discarded the new in-game set.", <P>'s row is back, and `localStorage['champions-atlas:current-sets:v1']` does not hold <P>.
- Add <P> again, `aria/Done` → the pop-up is still open without <P>'s row, and after `aria/Close` the button counts N − 1.
- Add every remaining Pokémon of one team the same way → "1 matching doubles team" and that team is listed. Add the rest → the pop-up closes by itself after the last `aria/Done`, the button is gone, focus is on `#matching-teams`, and the count reads "2 matching doubles teams".
- `aria/Clear filters` → the chip is gone and the move buttons are back. Click a card's Save button, then open Filters on Saved → no "In-game sets only" checkbox.
- Choose the in-game set (fresh storage): click the first Browse card's Wishlist button and open the team from the Wishlist list → all six cards have a button named "No in-game sets for <Pokémon>" showing 0, and no "More actions for <Pokémon>" button. Pick a Pokémon <P> of the team that is not a Greninja or Tatsugiri. On `${url}/in-game-sets` add <P> from `aria/Find a recorded Pokémon or add one`, `aria/Done`, then tap the "<P>, 1 in-game set" tile, click "Add another <P> set", `aria/Done`; reopen the Wishlist team → <P>'s button is primary-colored, shows 2 and is named "Choose in-game set for <P>".
- Tap that button → only the pop-up "Choose in-game <P> set" opens (exactly one `dialog[open]`), with two cards and `aria/Use set` disabled. Tap the second card, click `aria/Use set` → the notice "This team now uses in-game <P> set 2." and the button is muted and named "In-game set 2 of 2 for <P>"; `tab.reload()` keeps that name.
- Tap another Pokémon <Q>'s 0 button → the notice "No in-game sets for <Q> yet.", no pop-up, and the button still shows 0 after `tab.reload()`.
- Tap <P>'s name, then the sprite area of its card → each opens the pop-up "<P> set"; `aria/Close`.
- Click `aria/Save` → on the Saved team <P>'s button is still named "In-game set 2 of 2 for <P>", with the pencil on its left and "More actions for <P>" on its right, which still opens its pop-up.

## Gotchas

- A paste whose address is already in the catalog is not fetched: it bookmarks that catalog team and shows "Added to Wishlist." (read from source). Drive the import with a pokepast.es paste that is not in the catalog.
- pokepast.es answered the browser (`access-control-allow-origin: *`) when driven, so a valid import works in the browser. If it does not answer, the error is "Could not load this Poképaste. Check your connection and try again." and the import cannot be proved.
- A paste that fetched but fails validation shows its reason as an alert above the list, not in `#wishlist-error`. `https://pokepast.es/006bc5d28252a668` gave "Talonflame is missing an item. Check the link or paste and try again.". Only an unreadable link or ID uses `#wishlist-error`.
- The field keeps its text after an import finishes.
- In the team view, "Remove from Wishlist" is a menu item under `aria/More actions`; the buttons with that name belong to the list's cards.
- After removing from the team view the page may flash "This team is no longer in Wishlist." with a "Back to Wishlist" button for a moment before the list shows.
- The move buttons show only with two or more teams, Manual order, and no filters. A Pokémon filter, a regulation filter, "With EVs only" or "In-game sets only" turns them off (read from source).
- Imported teams and Browse bookmarks sit in the list for the current Battle format (doubles in the browser); the Battle format switch is iPhone app only.
- Not driven: the shared video picker and share intake (iPhone app only), and the Poképaste timeout message (needs a request that takes over 10 seconds).
