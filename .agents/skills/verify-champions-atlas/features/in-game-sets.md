# In-game sets

Recording a saved team's sets as in-game sets, the in-game sets page (`/in-game-sets`), and the win–loss record on a saved team.

## Sub-features

- Record all in-game sets: on a saved team, a "Record all in-game sets" button with the hint "Keeps VP estimates accurate. Doesn't change your game." It shows only while recording would change something. Recording shows the notice "Recorded this team's in-game sets on this device."
- Record one Pokémon: on a saved team, a member card's "More actions for <Pokémon>" button opens a pop-up with "Record in-game set" (visible only when that member differs from the recorded set). Recording shows "Recorded the in-game <Pokémon> set on this device."
- Record from the Saved list: a "Record N in-game set(s)" button above the list records the Pokémon that have no recorded set yet and shows "Recorded N in-game set(s) on this device."
- Replace dialog: when a Pokémon has several recorded copies, recording opens "Choose in-game sets to replace" (or "Record in-game <Pokémon> set" for one member) with radio choices, a "View in-game sets" link to `/in-game-sets`, `Cancel`, and "Record sets" / "Record set".
- In-game sets page: heading "In-game sets", one section per Pokémon labelled "<Pokémon> in-game sets" (alphabetical), and a search box "Find a recorded Pokémon or add one". Picking a recorded Pokémon narrows the page to its section and shows a removable chip. Picking an unrecorded one (marked "Add") adds a set for it and opens its editor.
- Empty state: "No in-game sets recorded yet. Search above to add a Pokémon, or record them from a Saved team." with a "Saved team" link.
- Set cards: each recorded set is a card. Tapping its item, ability, spread or a move opens the editor dialog "Edit in-game <Pokémon> set". Changes save as they are made ("Saved on this device."); `Done` closes it.
- Copies: the "Add a <Pokémon> copy" button adds another copy and opens its editor with "Discard new set" and, with two or more copies, "Set N of M" with "Previous set" and "Next set". Discarding shows "Discarded the new in-game set." The button is disabled at the copy limit.
- Remove: the trash button on a card ("Remove in-game <Pokémon> set", with a number after it when there are several copies) asks to confirm, then shows "Removed the in-game <Pokémon> set on this device."
- Win–loss record: on a saved team, a "Win–loss record" row (reads "0W – 0L", then for example "1W – 0L · 100%") opens a pop-up with "Win", "Loss", `Edit` (steps for wins and losses with "Add a win", "Remove a win", "Add a loss", "Remove a loss", and `Reset`) and `Done`. Reset asks to confirm "Reset this record to 0W – 0L?".
- Record on a result: "Win" and "Loss" also record the team's sets. A team that is not current asks first with a confirm ending "is not your current team. Record its sets as your in-game sets?"; declining still logs the result. The Edit steppers never record. A Pokémon with several copies replaces the copy this team last recorded into or matched; with none remembered, the replace dialog opens.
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
- Click `aria/Win` → the score reads 1W – 0L and "100% win rate · 1 game"; click `aria/Done` → the row reads "1W – 0L · 100%". After `tab.reload()` the row still reads "1W – 0L · 100%". No confirm, notice or dialog appears after Win, because the sets were just recorded.
- Reopen the pop-up, click `aria/Edit`, click the "Add a loss" button → 1W and 1L, "50% win rate"; click "Remove a loss" → back to 1W; click `aria/Reset` (accept the confirm) → "No games yet" and 0W – 0L; click `aria/Done`.
- Open `${url}/in-game-sets` → six sections for the six team members ("Archaludon in-game sets", "Garchomp in-game sets", "Gengar in-game sets", "Incineroar in-game sets", "Politoed in-game sets", "Rillaboom in-game sets"). Gengar-Mega is listed under "Gengar".
- Click the "Edit Archaludon item" button on the Archaludon card (find it in `tab.observe()`) → the dialog "Edit in-game Archaludon set" opens on "Item and ability"; click "Use Air Balloon item" (after "Show 5 more" when it is not among the first three Item rows) → the Item field reads "Air Balloon" and the dialog says "Saved on this device."; click `aria/Done` → the card shows "Item: Air Balloon". After `tab.reload()` the card still shows "Item: Air Balloon".
- Click the "Add a Archaludon copy" button → the editor opens with "Set 2 of 2" and `aria/Discard new set`; click `aria/Previous set` → "Set 1 of 2" with Air Balloon; click `aria/Next set`, then `aria/Discard new set` → the notice "Discarded the new in-game set." and the page has one Archaludon card again.
- Type "Garch" into `aria/Find a recorded Pokémon or add one` and pick Garchomp → only the "Garchomp in-game sets" section shows, with a chip "Remove Garchomp" (a reload clears the chip and shows all sections again).
- Click the "Remove in-game Garchomp set" button → the confirm is accepted and the notice "Removed the in-game Garchomp set on this device." shows; the Garchomp section is gone and still gone after `tab.reload()`.
- Open the saved team again (Saved list → `aria/Show all` → the team) → the Saved list now shows "Record 1 in-game set"; click it → the notice "Recorded 1 in-game set on this device." and the button disappears; `${url}/in-game-sets` lists Garchomp again.
- On the saved team, click the "More actions for Archaludon" button (its card now differs from the recorded set) → pop-up with "Record in-game set"; click "Record in-game set for Archaludon" → the notice "Recorded the in-game Archaludon set on this device."; `${url}/in-game-sets` shows "Item: Leftovers" on the Archaludon card.
- On `${url}/in-game-sets`, type "Sneasler" into `aria/Find a recorded Pokémon or add one` and pick the option marked "Add" → the editor "Edit in-game Sneasler set" opens with `aria/Discard new set`; click `aria/Done` → a "Sneasler in-game sets" section exists, and still exists after `tab.reload()`.
- Replace dialog: on `${url}/in-game-sets` click the "Add a Archaludon copy" button, then `aria/Done` → two Archaludon cards. On the saved team, click the "Edit Archaludon item" button, click "Use Magnet item", then `aria/Done` → the member card shows "Item: Magnet". Click `aria/Record all in-game sets` → the dialog "Choose in-game sets to replace" opens with the team's Archaludon beside "Recorded set 1" and "Recorded set 2", and `aria/Record sets` disabled. Click the radio "Replace recorded set 2 …" (its label ends with a VP figure, so find it in `tab.observe()`) → `aria/Record sets` enables; click it → the notice "Recorded this team's in-game sets on this device." and `${url}/in-game-sets` shows Archaludon cards with "Item: Leftovers" and "Item: Magnet".
- Win on a non-current team (fresh storage, `tab.setDialogs('accept')`): Browse → first team → `aria/Save`, open the "Win–loss record" row, click `aria/Win` → the confirm "… is not your current team. …" is accepted, the notice "Recorded this team's in-game sets on this device." shows and the score reads 1W – 0L; after `aria/Done` the team no longer shows "Record all in-game sets".
- Declined confirm: save a second team, `tab.setDialogs('dismiss')`, open its "Win–loss record" row and click `aria/Win` → 1W – 0L, no notice, and "Record all in-game sets" still shows after `aria/Done`.
- Current team: on the first team press `aria/Current team`, change one member's item, `aria/Done`, then click `aria/Win` in the record pop-up → no confirm, the Recorded notice shows, and `${url}/in-game-sets` shows the new item.
- Remembered copy: on `${url}/in-game-sets` add a second copy of that Pokémon. Back on the team change its item again and click `aria/Win` → no replace dialog; `/in-game-sets` shows the new item on the first copy and the second copy unchanged.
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
- Not driven: the dialog's `aria/Cancel` and "Keep recorded sets" choices; the account menu entry and sync are iPhone app only.
