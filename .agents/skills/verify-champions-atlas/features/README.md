# Champion's Atlas feature map

A user-facing sitemap of the app: what each feature is, how a user reaches it, how to drive it in the browser, and the end state that proves it works. `../SKILL.md` covers launching, evidence and cleanup; this directory says what to drive.

`npm run feature-map` (also in `make ci` and the pre-commit hook) fails when a feature file is missing from the Index, a `.svelte` file under `src/lib/components/` or `src/routes/` is missing from the Source map, or a written `` `aria/…` `` label or `` `#…` `` id is no longer in `src`.

## Baseline

Every feature file starts from this state unless it says otherwise:

- `make verify-up` has run and the tab from `../SKILL.md` is open.
- Storage is empty. Reset it from a page that does not load the app, then load the app:

  ```js
  await tab.goto(`${url}/favicon.svg`);
  await tab.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    for (const name of ['champions-atlas-teams', 'champions-atlas-catalog'])
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error(`${name} is still open`));
      });
  });
  await tab.goto(`${url}/`);
  ```

- The Help pop-up that opens on first load is closed with `aria/Close`, and `dialog[open]` is hidden. "Explore teams" is already on the page behind the pop-up, so waiting for it does not prove the pop-up closed.

The reset runs only before a file's first journey, never in the middle of one. A journey that needs more than this (a saved team, a Wishlist entry, a recorded set) says how to create it through the UI.

## Proof and skip reporting

- Evidence goes in `.verify/evidence/<YYYYMMDD-HHMMSS>-<feature>/`.
- Take numbered screenshots `NN-<step>.png` of both the action and the resulting state.
- Run a `tab.reload()` round-trip for anything that must persist, and screenshot the state after it.
- For a setting with no visible result, save the value read with `tab.evaluate(() => localStorage.getItem('<key>'))` as `storage.json`. Reads confirm what the UI did; a script that writes storage is never the proof.
- "It opens" is not proof: reach the end state the bullet names.
- Report the sub-features driven, the evidence paths, and what was not driven, each unreached path by name with its prerequisite. Never weaken a journey to make it pass.

## Selector convention

- `` `aria/<label>` `` is written only for a label that appears verbatim in `src` as a whole string literal or element text. `` `#<id>` `` is written only for an `id="…"` that appears verbatim in `src`.
- Labels that hold a name or a count ("Remove <Pokémon>", "Move <title> up", "Record 2 in-game sets"), labels that appear more than once on one screen, and browser pop-ups are never written in those two forms. Describe them in words and drive them from `tab.observe()`.
- Wait on text, a selector or a URL appearing. No fixed sleeps.

## Full sweep order

Run the index top to bottom. Each file resets to the baseline first.

## Index

- [shell-and-help](shell-and-help.md): bottom navigation, first-run Help, Help topics, last-page restore, what the browser cannot reach
- [browse-and-filters](browse-and-filters.md): team cards, paging, sort, Pokémon and detail filters, saved filter state
- [catalog-team-detail](catalog-team-detail.md): team page, Save, Wishlist, regulation, published paste, results and sources
- [saved-collection](saved-collection.md): Saved list, empty state, Favorites, sort, filters, reorder, current team, delete, move to Wishlist
- [saved-team-editor](saved-team-editor.md): saved team view, set editor, EV editor, moves, swaps, revert, custom team import
- [in-game-sets](in-game-sets.md): recording in-game sets, the in-game sets page, records
- [wishlist](wishlist.md): Wishlist list, Poképaste import, Wishlist team view, remove

## Source map

Which feature file to drive for a changed `.svelte` file. Names are relative to `src/lib/components/`, or to `src/` when they start with `routes/`. Each line names at most two feature files, the most direct first.

- `routes/+layout.svelte`, `routes/login/+page.svelte`, `HelpSheet.svelte`, `HelpButton.svelte`, `AppFooter.svelte`, `Disclosure.svelte` → [shell-and-help](shell-and-help.md)
- `routes/+page.svelte`, `ActionNotification.svelte` → [browse-and-filters](browse-and-filters.md)
- `WithEvsToggle.svelte` → [browse-and-filters](browse-and-filters.md), [saved-collection](saved-collection.md)
- `RegulationFilter.svelte` → [wishlist](wishlist.md), [saved-collection](saved-collection.md)
- `PokemonFilters.svelte`, `SortMenu.svelte`, `PageHeader.svelte` → [browse-and-filters](browse-and-filters.md), [saved-collection](saved-collection.md), [wishlist](wishlist.md)
- `PokemonPicker.svelte`, `RemovableChip.svelte`, `SpeciesLabel.svelte` → [browse-and-filters](browse-and-filters.md), [in-game-sets](in-game-sets.md)
- `TeamCard.svelte`, `TeamSummary.svelte` → [browse-and-filters](browse-and-filters.md), [wishlist](wishlist.md)
- `routes/teams/[id]/+page.svelte` → [catalog-team-detail](catalog-team-detail.md)
- `FullSetDialog.svelte` → [catalog-team-detail](catalog-team-detail.md), [wishlist](wishlist.md)
- `TeamSetGrid.svelte`, `SetDetails.svelte` → [catalog-team-detail](catalog-team-detail.md), [saved-team-editor](saved-team-editor.md)
- `routes/saved/+page.svelte` → [saved-collection](saved-collection.md)
- `CollectionPage.svelte` → [saved-collection](saved-collection.md), [wishlist](wishlist.md)
- `SavedTeamActions.svelte` → [saved-collection](saved-collection.md)
- `BackBar.svelte` → [saved-team-editor](saved-team-editor.md), [catalog-team-detail](catalog-team-detail.md)
- `routes/saved/new/+page.svelte`, `SavedTeamEditor.svelte`, `TeamMatchups.svelte`, `OpposingMoves.svelte`, `MatchupCard.svelte`, `BenchmarkColumns.svelte`, `SpreadNumbers.svelte`, `SpreadStrip.svelte`, `SetEditorDetails.svelte`, `SetEditorHeader.svelte`, `SetEditorMoves.svelte`, `SetEditorPokemonSuggestions.svelte`, `EvEditor.svelte`, `StatRows.svelte`, `SpreadPicks.svelte`, `SourceIcons.svelte`, `SuggestionList.svelte`, `SuggestionRow.svelte`, `SwapSuggestions.svelte`, `SetPreview.svelte`, `TeamSources.svelte`, `TypeBadge.svelte`, `TypeMark.svelte` → [saved-team-editor](saved-team-editor.md)
- `SetEditorSheet.svelte`, `SetEditorFooter.svelte`, `SetEditorDialog.svelte`, `MemberCard.svelte`, `SpreadStrip.svelte` → [saved-team-editor](saved-team-editor.md), [in-game-sets](in-game-sets.md)
- `Modal.svelte`, `ui/button/button.svelte`, `PokemonSprite.svelte`, `ItemIcon.svelte` → [saved-team-editor](saved-team-editor.md), [browse-and-filters](browse-and-filters.md)
- `routes/in-game-sets/+page.svelte`, `CurrentSetSaveButton.svelte`, `CurrentSetChooser.svelte`, `CurrentSetPrompt.svelte`, `RecordPanel.svelte` → [in-game-sets](in-game-sets.md)
- `MemberCurrentSetControls.svelte`, `SetVpCost.svelte` → [in-game-sets](in-game-sets.md), [saved-team-editor](saved-team-editor.md)
- `routes/wishlist/+page.svelte`, `WishlistList.svelte`, `WishlistTeamView.svelte` → [wishlist](wishlist.md)
- `SettingsSheet.svelte`, `NotificationSettings.svelte` → not driven (iPhone app only): report the iPhone steps instead

## Entry contract

Every feature file has:

- an H1 and a one-line summary;
- exactly four H2s in this order: `## Sub-features`, `## How to get to it (user POV)`, `## Driving it in the browser`, `## Gotchas`;
- drive bullets of the form `action → observable end state`;
- behavior-level wording short enough to run without reading source, with quoted wording copied from the source;
- every sub-feature that needs the iPhone app marked "(iPhone app only)" in `## Sub-features` and left out of the drive bullets.

`## Gotchas` holds only known limits and facts read from source or seen while driving, never guesses.
