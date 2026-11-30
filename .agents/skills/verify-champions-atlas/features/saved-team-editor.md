# Saved team editor

One saved team at `/saved?team=<id>`: its six member cards, the set editor pop-up, revert, the Team tools row (Details, Swaps, Team text), and custom team import at `/saved/new`.

## Sub-features

- Team view: the team name as heading, a "Back to Saved" link, and the header buttons `Current team`, `Favorite` and `Copy team text`. The win–loss record, "Record all in-game sets", `Move to Wishlist` and `Delete` sit here too (see `in-game-sets.md` and `saved-collection.md`).
- Member cards: six, in the section labelled "Your team"; each card is a section labelled `<Pokémon> set`. Parts that open the set editor: the name and sprite (`Change <Pokémon>`), the item icon (`Edit <Pokémon> item`, only when the set has an item), the ability (`Edit <Pokémon> ability`), the EV strip with the nature (`Edit <Pokémon> EV spread and nature`) and four move rows (`Edit <Pokémon> move N: <move>`). The strip lists HP, Atk, Def, SpA, SpD and Spe, with an arrow on the stats the nature raises and lowers.
- Card header icons: `Revert changes for <Pokémon>` (only while the set differs from how it looked when the page loaded) and `More actions for <Pokémon>` (only while the set can still be recorded: a VP cost line and `Record in-game set`, covered in `in-game-sets.md`).
- Set editor pop-up (`Edit <Pokémon> set`): section buttons "Pokémon", "Details", "EVs", "Moves" (titles "Pokémon", "Item and ability", "EV spread", "Moves"); a footer with the status line ("Saved on this device." or "Unsaved input."), the VP cost, `Cancel` and `Done`. A card part opens the matching section.
  - Details: `Item` and `Ability` fields with suggestion rows (`Use <name> item`, `Use <name> ability`) and a clear button. Unknown text gives "Choose a known item." or "Choose a known ability.".
  - EVs: the nature field `#set-nature-input` with `Clear nature` and nature tiles (`Use <nature> nature`); spread suggestions in `#set-spread-suggestions` under the heading "Atlas picks", rows from other players with no source line, own rows marked "Original team", "My in-game set" or "Favorite team", and a single computed row such as "Max Attack and Speed" when no one has a spread (`Use <nature> spread <spread>`); `Adjust EVs manually` opens a pop-up with a slider, a number box (`<stat> EV`), `0`, `32` and a fill button (`Fill remaining EVs into <stat>`) for each stat; the help buttons `About natures`, `About EVs` and `About Atlas picks` open the topic Help pop-up.
  - Moves: four buttons (`Change move N: <move>`, `Choose move N` for an empty slot), a "Suggested swaps" list (`Replace <old> with <new>`), and a finder per slot ("Replacing <move>", `Back`, `Remove`, "Find a move for slot N", type filters `Show only <type> moves`, rows `Use <move>`).
  - Pokémon: `#set-pokemon-input` ("Search any Pokémon…") and rows `Preview <Pokémon> set`. Choosing one stages the change: the footer button becomes `Apply swap` and `Back` undoes it.
- Team tools (group "Team tools" under the cards): `Details` (team name `#team-name`, creator, results and sources, `View catalog details`), `Swaps` ("Suggested swaps" and "Swap in a specific Pokémon", then `Apply swap`) and `Team text` (`Showdown team text` box, `Save team text`, `Reset text`).
- Custom team import (`/saved/new`): the form "Custom team import" with "Team name", "Team text" and `Save custom team`. The team is saved in the current regulation and battle format; the app does not check legality.
- Swipe right from the left screen edge goes back to Saved, and swiping a pop-up down dismisses it (iPhone app only).
- The battle format a custom team is saved in is switched in Settings (iPhone app only); the browser stays on doubles.

## How to get to it (user POV)

- Browse → tap a team card → `Save` on the team page: the team is saved and opens in the editor (see `catalog-team-detail.md`).
- Saved → tap a team row (see `saved-collection.md`).
- Saved → `Add custom team` → paste team text → `Save custom team`: the new team opens in the editor.
- Moving a Wishlist team to Saved opens it here with "Team moved to Saved." (see `wishlist.md`).

## Driving it in the browser

Start from the baseline in `README.md`. The steps share one saved team and run in this order.

- Save a team: click the first team card in Browse, then `aria/Save` → URL becomes `${url}/saved?team=<id>`, `aria/Your team` holds six sections named `<Pokémon> set`, and a `fullPage` screenshot shows them two per row.
- Item: click `Edit <Pokémon> item` on a card (name from `tab.observe()`) → a pop-up `Edit <Pokémon> set` opens on "Item and ability" with the current item in the Item field. Type a different known item (for example `Life Orb`) and press Tab → the status line goes from "Unsaved input." to "Saved on this device." and `tab.text()` shows `Item: Life Orb` for that card. `aria/Done` → the pop-up closes and the card keeps the new item icon. `tab.reload()` → the card still reads `Item: Life Orb` and its revert button is gone.
- Item error: type `Banana` in the Item field and press Tab → alert "Choose a known item.", the status stays "Unsaved input.", the card keeps its item and focus is back in the field. `aria/Cancel` closes the pop-up.
- Ability: click `Edit <Pokémon> ability` on a Pokémon with two abilities, then the row named `Use <other ability> ability` → the Ability field and the card's ability text change; `aria/Done`.
- Nature: click `Edit <Pokémon> EV spread and nature` → the pop-up opens on "EV spread". Fill `#set-nature-input` with `Careful` and click the pop-up title → the card behind reads `Nature: Careful`, with the arrow on SpD (raised) and SpA (lowered).
- Manual EVs: `aria/Adjust EVs manually` → a second pop-up "Adjust EVs manually" showing "66 / 66". Set two number boxes so the total stays 66 (one down by 2, another up by 2: HP EV 30 and Spe EV 2 on a 32 HP / 10 Def / 24 SpD set) → still "66 / 66". Its Done (the top pop-up's) → back on the EVs section, the allocation line reads "30 HP / 10 Def / 24 SpD / 2 Spe · 66 / 66". Editor `aria/Done` → the card strip shows the new numbers. Repeat on another member and `tab.reload()` → its nature and spread are unchanged.
- EV total: in the manual pop-up set one box so the total is not 66 and press its Done → the pop-up stays open with "Changed EV spreads must total 66 points (currently N)." (N is the real total). The button named `Fill remaining EVs into <stat>` brings the total back to 66; the pop-up's Cancel closes it and the spread is the one it opened with.
- Recorded spread: click a row in `#set-spread-suggestions` (name from `tab.observe()`), then `aria/Done` → the card strip and nature show that spread. Reopen it and `aria/Clear nature` → the card reads "Unknown nature" with no arrows; `aria/Cancel` → the nature is back. With a nature set the list is never empty; `aria/Clear nature` → it reads "Choose a Nature to see EV spread suggestions, or adjust EVs manually.".
- Topic help: `aria/About natures` → a Help pop-up "Nature" with "Raises one stat by 10% and lowers another."; `aria/Close` → back in the editor. `aria/About EVs` → "EVs" with "Stat points: 66 per Pokémon, up to 32 in one stat.". `aria/About Atlas picks` → "Atlas picks" with "Your own teams' spreads sit on top.".
- Moves: click `Edit <Pokémon> move N: <move>` → the pop-up opens on "Moves" with four `Change move N: <move>` buttons and a "Suggested swaps" list. Click a row named `Replace <old> with <new>` → that slot's button names the new move and the card behind shows it.
- Move finder: click `Change move N: <move>` → "Replacing <move>" with `aria/Back` and `aria/Remove`. Type part of a move name into the "Find a move for slot N" box and click the option → back on the four buttons, the slot shows the new move. `aria/Remove` instead → the slot button reads `Choose move N` and the card shows "Empty".
- Cancel: after an edit has committed (the card changed), `aria/Cancel` → the pop-up closes and the card shows what it had when the pop-up opened. `aria/Done` keeps the edit.
- Revert: on a card edited in this visit click `Revert changes for <Pokémon>` → "Set changes reverted." (`waitForText` right after the click) and the card is back to how it looked when the page loaded; its revert button is gone.
- Change the Pokémon: click `Change <Pokémon>` → the pop-up opens on "Pokémon" with `#set-pokemon-input`. Click a row named `Preview <Pokémon> set` → a preview "Replaces <old>"; the footer shows `Cancel` and `aria/Apply swap` and the status reads "Unsaved input.". `aria/Back` → the footer is `Cancel` and `Done` again. Pick a row again and `aria/Apply swap` → the pop-up closes and the card is now named `<new Pokémon> set`.
- Swap suggestion: `aria/Swaps` → pop-up "Swaps" with the list `aria/Suggested swaps`. Click a row named `Preview <Pokémon> set for slot N` → a preview "Replaces <current Pokémon>" with `Cancel` and `aria/Apply swap`. `aria/Apply swap` → "Swap applied." and that slot's card is the new Pokémon; `tab.reload()` keeps it.
- Specific swap: in the Swaps pop-up type a name into the "Swap in a specific Pokémon" box and click the option → a list "Swap suggestions for <name>" with one row per slot; `Clear` empties it. Preview a row and `aria/Cancel` → the pop-up closes and no slot changed.
- Team name: `aria/Details` → pop-up "Details" with `#team-name`. Fill `Verify Squad` and press Enter → a line "Original: <old name>" appears; `aria/Done` → the heading reads "Verify Squad"; `tab.reload()` keeps it. Fill an empty name → `#team-name-error` reads "Give this team a name." and `aria/Done` keeps the pop-up open.
- Catalog link: in Details, `aria/View catalog details` (teams saved from the catalog only) → URL `${url}/teams/<id>` showing the unedited team; `tab.back()` returns to the editor.
- Team text: `aria/Team text` → pop-up "Team text"; `aria/Showdown team text` holds the six sets. Change one item name and `aria/Save team text` → "Team text saved." and the card shows the new item. A Mega card keeps its "-Mega" name. While the text is edited, `aria/Details` and `aria/Swaps` are disabled and "Save or reset team text before changing the team." shows.
- Team text error: an unknown item in the text and `aria/Save team text` → alert "<Pokémon>: Choose a known item." and the pop-up stays open; `aria/Reset text` → the saved text is back and the alert is gone. With edited text, `aria/Cancel` → confirm "Discard unsaved input?" (accepted by the dialog policy) and the pop-up closes.
- More actions: click `More actions for <Pokémon>` on a card → a small pop-up with a VP cost line and `Record in-game set`; Escape closes it.
- Header buttons: `aria/Favorite` → `aria-pressed="true"` and title "Remove from favorites"; `aria/Current team` → pressed, title "Stop using as current team" and the notice "Recorded this team's in-game sets on this device."; `aria/Copy team text` → "Team text copied.". After `tab.reload()` both stay pressed.
- Custom team: Saved list → `aria/Add custom team` → URL `${url}/saved/new` with the heading "Add custom team". Fill the Team name box with `Custom Squad` and the Team text box with `not a team`, then `aria/Save custom team` → alert "Paste must contain six sets", URL unchanged. Replace the text with the text read from a saved team's Team text pop-up and `aria/Save custom team` → URL becomes `${url}/saved?team=<id>`, the heading is "Custom Squad" and six cards show; `tab.reload()` keeps the team.

## Gotchas

- Edits save when they commit ("Saved on this device."); `aria/Done` only closes the pop-up. `aria/Cancel` undoes everything changed since the pop-up opened.
- Leaving a field commits it: Tab out of the Item field and a click on the pop-up title after the nature field both worked. Unknown text stays "Unsaved input." with an alert ("Choose a known item.", "Choose a known ability.", "Choose a standard nature." or "Choose a known move.") and focus returns to the field.
- A changed EV spread must total 66, with at most 32 in one stat.
- Revert goes back to the set as it was when this page loaded, not to the catalog original, so `tab.reload()` clears the revert buttons. In source it is also blocked, with the reason under `More actions for <Pokémon>`, when it would duplicate a Pokémon or keep a third Mega.
- A card shows its item as an icon only: read the name from `tab.text()` (`Item: <name>`) or the button's `title`. The nature is `Nature: <name>` in `tab.text()` plus the arrows in the strip. The item button exists only when the set has an item.
- Six cards never fit one row (two per row at 393 px, three from the `lg` breakpoint), so compare card positions within a row, not across the grid.
- Notices last 3 seconds: wait for the text right after the click.
- Turning on Current team records the team's in-game sets, and `More actions for <Pokémon>` then disappears from cards whose sets are all recorded. Check More actions first.
- The Saved list stays in the page, hidden, behind the editor: CSS selectors by label can match its rows first and `document.querySelector('h1')` finds "Saved"; `aria/` selectors and `tab.text()` skip it.
- The manual EV pop-up opens above the set editor; while it is open the editor underneath is inert, so `aria/Done` and `aria/Cancel` act on the top pop-up.
- Team text lists a Mega Pokémon under its base species ("Gengar @ Gengarite" for the card "Gengar-Mega"). Saving keeps the card's name unless that set's Mega Stone changed.
- Leaving the page or closing Team text with unsaved edits asks "Discard unsaved input?"; it needs `tab.setDialogs('accept')`.
