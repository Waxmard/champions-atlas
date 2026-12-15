# In-game sets

Recording a saved team's sets as in-game sets, the in-game sets page (`/in-game-sets`), and the win–loss record on a saved team.

## Sub-features

- Record all in-game sets: on a saved team, a "Record all in-game sets" button with the hint "Keeps VP estimates accurate." It shows only while recording would change something. Recording shows the notice "Recorded this team's in-game sets on this device."
- Record one Pokémon: on a saved team, a member card's "More actions for <Pokémon>" button opens a pop-up with "Record in-game set" (visible only when that member differs from the recorded set). Recording shows "Recorded the in-game <Pokémon> set on this device."
- Record from the Saved list: a "Record N in-game set(s)" button above the list records the Pokémon that have no recorded set yet and shows "Recorded N in-game set(s) on this device."
- In-game sets button: a saved team's card whose Pokémon has several recorded copies always shows a button reading "N in-game sets" (its name is "N in-game sets for <Pokémon>", so find it in `tab.observe()`). It opens "Record in-game <Pokémon> set" with the copies as cards captioned "Set N · … of changes"; tapping a card (a checkbox named "Replace recorded <Pokémon> set N") selects it with a primary ring, and tapping it again unselects it. It also has a "View in-game sets" link to `/in-game-sets`, `Cancel`, and `Record set` (disabled until a card is selected). When the team's set is already on a copy, that copy is preselected and `Record set` stays disabled until another card is selected; recording into another copy leaves the first copy as it was. Otherwise the remembered copy, or else the only copy holding an item, is preselected.
- In-game sets page: heading "In-game sets", one section per Pokémon labelled "<Pokémon> in-game sets" (alphabetical), and a search box "Find a recorded Pokémon or add one". Picking a recorded Pokémon narrows the page to its section and shows a removable chip. Picking an unrecorded one (marked "Add") adds a set for it and opens its editor.
- Empty state: "No in-game sets recorded yet. Add a Pokémon above, or record them from a Saved team." with a "Saved team" link.
- Set cards: each recorded set is a card. Tapping its item, ability, spread or a move opens the editor dialog "Edit in-game <Pokémon> set". Changes save as they are made ("Saved on this device."); `Done` closes it.
- Copies: the "Add a <Pokémon> copy" button adds another copy and opens its editor with "Discard new set" and, with two or more copies, "Set N of M" with "Previous set" and "Next set". Discarding shows "Discarded the new in-game set." The button is disabled at the copy limit.
- Remove: the trash button on a card ("Remove in-game <Pokémon> set", with a number after it when there are several copies) asks to confirm, then shows "Removed the in-game <Pokémon> set on this device."
- Win–loss record: on a saved team, a "Win–loss record" row (reads "0W – 0L", then for example "1W – 0L · 100%") opens a pop-up with "Win", "Loss", `Edit` (steps for wins and losses with "Add a win", "Remove a win", "Add a loss", "Remove a loss", and `Reset`) and `Done`. Reset asks to confirm "Reset this record to 0W – 0L?".
- Record on a result: "Win" and "Loss" never ask anything. On the current team they record its sets quietly, reusing the copy the team remembers; a Pokémon with several copies and none remembered is skipped without a message. A team that is not current records nothing on a result. The Edit steppers never record. Every Record button and Current team reuse the remembered copy, or else the only copy holding an item; a Pokémon still undecided is skipped with the notice "N Pokémon has/have several in-game sets. Tap the in-game sets button on the team to choose."
- Account menu entry "In-game sets" (iPhone app only).
- Sync of recorded sets across devices (iPhone app only).

## How to get to it (user POV)

- Save a team (Browse → a team → Save). The saved team shows "Record all in-game sets", the per-member "More actions for <Pokémon>" pop-up and the "Win–loss record" row.
- The Saved list shows "Record N in-game set(s)" while some Pokémon on saved teams have no recorded set.
- On the iPhone app, the signed-in account menu has an "In-game sets" entry that opens `/in-game-sets`. The empty state links back to Saved.

## Driving it in the browser

- Open `${url}/in-game-sets` on empty storage → "No in-game sets recorded yet." with the search box and no sections.
- Browse → click the first team card → click `aria/Save` → URL becomes `/saved?team=<id>` and the page shows `aria/Record all in-game sets`.
- Click `aria/Record all in-game sets` → the notice "Recorded this team's in-game sets on this device." and the button disappears.
- Click the "Win–loss record" row (its observed name is "Win–loss record 0 wins, 0 losses", so find it in `tab.observe()`) → the pop-up opens with "No games yet".
- Click `aria/Win` → the score reads 1W – 0L and "100% win rate · 1 game"; click `aria/Done` → the row reads "1W – 0L · 100%". After `tab.reload()` the row still reads "1W – 0L · 100%". No confirm, notice or dialog appears after Win.
- Reopen the pop-up, click `aria/Edit`, click the "Add a loss" button → 1W and 1L, "50% win rate"; click "Remove a loss" → back to 1W; click `aria/Reset` (accept the confirm) → "No games yet" and 0W – 0L; click `aria/Done`.
- Open `${url}/in-game-sets` → six sections for the six team members ("Archaludon in-game sets", "Garchomp in-game sets", "Gengar in-game sets", "Incineroar in-game sets", "Politoed in-game sets", "Rillaboom in-game sets"). Gengar-Mega is listed under "Gengar".
- Click the "Edit Archaludon item" button on the Archaludon card (find it in `tab.observe()`) → the dialog "Edit in-game Archaludon set" opens on "Item and ability"; click "Use Air Balloon item" (after "Show 5 more" when it is not among the first three Item rows) → the Item field reads "Air Balloon" and the dialog says "Saved on this device."; click `aria/Done` → the card shows "Item: Air Balloon". After `tab.reload()` the card still shows "Item: Air Balloon".
- Click the "Add a Archaludon copy" button → the editor opens with "Set 2 of 2" and `aria/Discard new set`; click `aria/Previous set` → "Set 1 of 2" with Air Balloon; click `aria/Next set`, then `aria/Discard new set` → the notice "Discarded the new in-game set." and the page has one Archaludon card again.
- Type "Garch" into `aria/Find a recorded Pokémon or add one` and pick Garchomp → only the "Garchomp in-game sets" section shows, with a chip "Remove Garchomp" (a reload clears the chip and shows all sections again).
- Click the "Remove in-game Garchomp set" button → the confirm is accepted and the notice "Removed the in-game Garchomp set on this device." shows; the Garchomp section is gone and still gone after `tab.reload()`.
- Open the saved team again (Saved list → `aria/Show all` → the team) → the Saved list now shows "Record 1 in-game set"; click it → the notice "Recorded 1 in-game set on this device." and the button disappears; `${url}/in-game-sets` lists Garchomp again.
- On the saved team, click the "More actions for Archaludon" button (its card now differs from the recorded set) → pop-up with "Record in-game set"; click "Record in-game set for Archaludon" → the notice "Recorded the in-game Archaludon set on this device."; `${url}/in-game-sets` shows "Item: Leftovers" on the Archaludon card.
- On `${url}/in-game-sets`, type "Sneasler" into `aria/Find a recorded Pokémon or add one` and pick the option marked "Add" → the editor "Edit in-game Sneasler set" opens with `aria/Discard new set`; click `aria/Done` → a "Sneasler in-game sets" section exists, and still exists after `tab.reload()`.
- In-game sets button (fresh storage): pick a Pokémon <P> on the first Browse team (Gholdengo on 2026-12-08; the first team changes with the catalog). On `${url}/in-game-sets` type <P> into `aria/Find a recorded Pokémon or add one`, pick the option marked "Add", click `aria/Done`, then click the "Add a <P> copy" button and `aria/Done` → two <P> cards. Both copies have no item. Browse → first team → `aria/Save` → a "2 in-game sets" button under the <P> card and under no other card. Tap it → the pop-up "Record in-game <P> set" shows exactly two <P> cards side by side, captioned "Set 1 · … of changes" and "Set 2 · … of changes", nothing selected and `aria/Record set` disabled. Tap the second card (its checkbox is "Replace recorded <P> set 2") → a primary ring on it and `aria/Record set` enables; tap it again → no ring, disabled. Click `aria/Cancel`. Press `aria/Current team` → no pop-up, the notice "1 Pokémon has several in-game sets. Tap the in-game sets button on the team to choose.", and the "2 in-game sets" button is still there. Click `aria/Record all in-game sets` → no pop-up, the same notice.
- Win with an unresolved copy: open the "Win–loss record" row and click `aria/Win` → 1W – 0L, no confirm, no dialog and no "several in-game sets" notice; after `aria/Done` "Record all in-game sets" still shows.
- Record into a chosen copy: tap the "2 in-game sets" button, tap the second card, then `aria/Record set` → the notice "Recorded the in-game <P> set on this device." and the button stays; `${url}/in-game-sets` shows the team's <P> (its item) on the second card and the first card unchanged.
- Switch copy: tap the "2 in-game sets" button → the second card is preselected and `aria/Record set` is disabled. Tap the first card → `aria/Record set` enables; click it → the notice "Recorded the in-game <P> set on this device."; `${url}/in-game-sets` shows the team's <P> on both cards. Tap the button again → the first card is preselected, also after `tab.reload()`.
- Remembered copy: back on the team change <P>'s item, `aria/Done`; tap the "2 in-game sets" button → the second card is preselected and `aria/Record set` is enabled; `aria/Cancel`. Click `aria/Win` → no pop-up, the Recorded notice shows, and `/in-game-sets` shows the new item on the second card. Change the item again and click `aria/Record all in-game sets` → no pop-up, same result.
- Item rule (fresh storage): add <P> and a copy as above, then give the second card any item (its "Edit <P> item" button, pick one, `aria/Done`). Save the first Browse team and press `aria/Current team` → no pop-up, the notice "Recorded this team's in-game sets on this device.", the "2 in-game sets" button still shows, and `/in-game-sets` shows the team's <P> on the second card with the first card still item-less.
- Win on a non-current team: save a second team whose sets differ from the recorded ones, open its "Win–loss record" row and click `aria/Win` → the score rises, no confirm and no notice; after `aria/Done` "Record all in-game sets" still shows.
- Edit steppers: with a set changed again, open `aria/Edit` and click "Add a win" → the count rises with no confirm and no notice, and "Record all in-game sets" stays visible.

## Gotchas

- The browser has no menu entry for `/in-game-sets` (the account menu only renders when signed in, which needs the iPhone app). Direct navigation to `${url}/in-game-sets` works and loads without signing in; the only in-app link to the route is the account menu item in `src/routes/+layout.svelte`.
- Visiting `/in-game-sets` does not change the remembered last page: after opening it, a bare `${url}/` still returns to `/saved` (`champions-atlas:last-page:v1` stayed `/saved`).
- Recording is offered only when it would change something. After "Record all in-game sets" on an unchanged team the button is gone; to see it again, remove a set on `/in-game-sets` or change a member on the saved team (see `saved-team-editor`).
- "Record all in-game sets" on the Saved list records only Pokémon with no recorded set. A saved member that differs from an existing recorded set is recorded from its own "Record in-game set" button on the saved team.
- A notice is a short toast. Wait for its text, then take the screenshot straight away.
- Removing the only copy of a Pokémon removes its section. The Pokémon filter chips on the page are not saved across a reload.
- The Saved list has Favorites on by default, so a list with no starred team shows "No favorite teams yet" until `aria/Show all` is clicked (see `saved-collection`).
- The remove and reset buttons use `confirm()`; they hang unless `tab.setDialogs('accept')` ran.
- The "Win–loss record" row's accessible name includes the score ("Win–loss record 0 wins, 0 losses"), so `aria/Win–loss record` does not select it; use `tab.observe()`.
- Adding a Pokémon from the search box starts it with no item.
- Not driven: the account menu entry and sync are iPhone app only.
