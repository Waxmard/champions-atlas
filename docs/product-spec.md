# Product specification

Champion's Atlas is an iOS app that helps you choose Pokémon Champions doubles
and singles teams. Existing spreadsheets are awkward to browse, and missingNO loses filters
when opening a team. The product focuses on reliable, fast discovery. Browser
development, preview, and tests are local shared-UI tools, not a supported website
or PWA.

This document records agreed behavior that lives nowhere else: discovery and
browsing, saved-team editing and similarity rules, and acceptance criteria. It
holds rules and constraints only. Button labels, row counts, layout, and
animation stay out, because the running app already shows them. Import and
result-ordering rules are in [data sources](data-sources.md), the synced record
model is in [iOS installation and Firebase sync](firebase.md), and user-facing
behavior, tooling, and commands are in the [README](../README.md) and
`AGENTS.md`.

## Discovery and browsing

- Choose a **Battle format**, **Doubles** or **Singles**, in **Settings**.
  Doubles is the default and the choice syncs with the account. It limits
  Browse, Saved, Wishlist, suggestions, Swaps ladder pairings, the current-team
  shortcut, new-team dots, and notifications to that format's teams. Recorded
  in-game sets and VP costs are shared across both formats. Choosing a format
  clears the Browse filters and the Saved and Wishlist Pokémon search, keeps you
  on the Browse, Saved, or Wishlist list you are on, and opens the Saved list
  from any other page. Switching with a saved team open opens the saved team
  last open in the other format, or the Saved list when there is none. If you
  keep unsaved edits on the open page, the format does not change. A saved team
  stays in the format it was saved or created in. Singles teams come from a
  subset of the sources (see [data sources](data-sources.md)).
- Combine multiple Pokémon filters using AND: every selected Pokémon must occur
  on the team.
- Attach item, move, and ability constraints to the selected Pokémon. A matching
  item on a different teammate does not satisfy that constraint.
- In Browse, a base Pokémon and its Mega share one selectable identity.
  Garchomp, Garchomp-Mega, and Garchomp-Mega-Z share Garchomp; Mawile and
  Mawile-Mega share Mawile; Floette-Eternal, Floette-Eternal-Mega, and
  Floette-Mega share Floette-Eternal. Ordinary Floette remains separate. Held
  item starts at Any item, followed by observed applicable Mega Stones ordered
  by frequency, then other observed items by descending frequency with item-name
  ties in deterministic ascending order. Options use the full catalog. An
  optional item constraint applies to that same actual team member. This Browse
  identity does not change imported species/forms, exports, or battle
  calculations. Legacy filters canonicalize to the shared identity while
  retaining explicit constraints; duplicate aliases remain invalid.
- Browse lists every regulation, newest first, with each card labelled by
  regulation. Its filters include **Unknown regulation only** (`?unknown=1`) and
  **With EVs only** (`?evs=1`), which lists only teams whose six Pokémon all
  have complete EV spreads. Older links and saved filters that carry a
  regulation choice are ignored.
- A team of Unknown regulation shows a regulation picker on its page, offering
  only regulations whose roster the whole team is legal in. The choice is saved
  on the device, marked "Set by you", synced with a signed-in account, and
  treated as the team's regulation everywhere. Choosing "Regulation unknown"
  reverts it.
- Prioritize relevant results with the ordering in [data sources](data-sources.md).
- Saving or moving a team does not hide its catalog entry; Browse filters still
  apply.
- Show available team sets and original sources. Browse and Wishlist cards show
  one source chip: the ladder platform or tournament name for a reported result,
  or the featured channel or listing source otherwise. Keep placements on team
  details, and show result evidence, paste links, and copyable rental/replica
  codes when published.
- List a YouTuber's copy of a team once. When a team's only sources are a
  YouTube channel, and exactly one other team with a paste, published on or
  before it, has the same regulation and identical sets (Pokémon, item,
  ability, moves, nature, and EV spread), Browse shows that earlier team with
  the video added as a source. A team without EV spreads never counts as
  identical. Otherwise the copy stays listed on its own.
- Preserve Browse filters and scroll position when opening teams and returning.
  Back to teams stays visible while browsing a team.
- Encode Browse filters in the URL so a refresh or shared link restores the selection.
- The Browse **Sort** menu offers **Best results** (the default ordering) and
  **VP spend** (`?sort=vp`, lowest expected VP spend first), remembered with
  the Browse filters. When shown, **Clear filters** also resets the sort.
  **VP spend** is unavailable until an in-game set is recorded.
- Mark Browse cards from the latest catalog batch of the chosen format (the most
  recent publish that added teams of that format) with a blue dot before the
  team name; the dot stays until a later batch of that format replaces it.
  **New teams only** in Browse filters (`?new=1`) shows just those teams.
- Signed-in iPhone users choose catalog notifications in **Settings**; the
  choices are stored on the device, and each device gets banners only for its
  chosen format. **New teams** (on by default) sends one banner per batch
  counting its current-regulation teams and naming the tournaments and
  YouTubers they came from. Tapping it opens Browse with **New teams only** on.
- **Teams with your Pokémon** holds a list of Pokémon (empty by default), chosen
  from the current regulation's roster and the Pokémon on catalog teams. When a
  batch has a current-regulation team with any of them, the catalog refresh
  sends a separate banner counting those teams, whether or not **New teams** is
  on. Tapping it opens Browse with **New teams only** on, also filtered to that
  Pokémon when exactly one matched.
- Each of the two has its own **Include teams without EV spreads** option, on
  by default. Turning it off leaves teams without EV spreads out of that
  banner's count; no banner is sent when none remain.
- Save current teams locally. Configured account sync is described in
  [iOS installation and Firebase sync](firebase.md).
- Distinguish teams usable unchanged from teams requiring adaptation. Do not
  silently modify imported teams.

Tournament details support team selection, not a separate tournament-browsing
product. A compact result label is sufficient.

Not imported: Limitless API, VGC History, and MetaVGC. PokéKit stays later-use only, because aggregate spreads are not
proof of an individual team's build or a Champions ladder finish. This policy
adds no paid API, scraper, or subscription.

## Saved teams, similarity, and editing

Open a catalog team and choose **Save**, or choose **Save** on a Wishlist
card; the team opens in the Saved editor. **Saved** keeps an immutable original and an editable copy. Catalog
originals retain the full published sets and source metadata available when
saved; show that metadata as evidence for the original, not the edited version.
Older saved teams show only metadata they retained. Custom originals are
starting teams without public source claims; never backfill legacy originals from
a refreshed catalog.

Saved and Wishlist together hold at most 2,000 teams across both formats.
Adding past the limit is refused with a message that names it and asks you to
remove a team first.

Saved originals link to current catalog details when the original ID matches,
or otherwise when their canonical Poképaste or VRPastes URL exactly and uniquely
matches a catalog URL. Current details do not change the original evidence,
saved edits, or independent team copies. Teams without a match remain usable
without a catalog link or warning.

**Revert changes** restores a team slot to its state when you opened the team.
It is unavailable when the set is unchanged, while editing or deleting, or when
restoration conflicts with the current roster.

A Saved team has a **Win–loss record**. The percentage is the share of games
won, rounded to a whole number, and is omitted before the first game. The
record never goes below zero, resets only after confirmation, and is
unavailable while edits are pending or the team changed elsewhere. It is saved
with the team, so it stays when the team moves between Saved and Wishlist and
syncs like other team content. On iPhone, the **Log Game Result** shortcut
action names the current team, or the first team in Saved order when none is
current, asks for **Win** or **Loss**, and logs it without opening the app.
Results logged this way join the record the next time the app is opened.

Completed valid text saves on blur or Enter. Selections, clears, and suggestions
save immediately and close the keyboard, and other editor text fields keep focus
until a valid option is chosen or cleared. In **Adjust EVs manually**, changes
apply on **Done**, which stays open and says why when a changed spread does not
total 66; **Cancel** leaves the spread as it was. Item suggestions include all
valid Pokémon Champions items for the Pokémon, ability suggestions include all
legal species abilities, and nature suggestions include all 25 standard
natures. There is no separate Apply step.

The Moves section opens on the four moves as large 2×2 tiles coloured like the
move tiles on set cards, followed by four suggested swaps and **Show 5 more**.
Each swap row shows the current move's tile, an arrow, and the new move's tile,
and applies in one tap. A swap fills
the first empty slot; otherwise it replaces the current move that catalog sets
of this Pokémon running the new move most often leave out. Tapping a tile opens
the finder for that slot: **Back**, a line saying what is being replaced,
**Remove**, the **Find a move…** box, a row of type icons (only types the
Pokémon can use) that narrows the box and the list to one type, and the full
move list. A pick, **Remove** or **Back** returns to the tiles.

**Done** commits valid pending input. **Cancel** discards pending input and
restores the set to how it was when the editor opened, undoing changes saved
while it was open, without asking. If the set cannot be restored, the editor
stays open and says so, and **Done** then closes it with the saved changes kept.
**Advanced set text** explicitly replaces a set. Structured edits preserve
nicknames and untouched supported lines; they never guess unknown values.

**Save team text** replaces the current sets with the edited Showdown text;
**Reset text** discards its unsaved changes. While team text is unsaved, team
selection and competing edits are unavailable. Reordered sets keep their
Pokémon's metadata and unchanged legacy details. A set whose text names the base
form of a saved Mega or alternate form ("Gengar @ Gengarite" for Gengar-Mega)
keeps that Pokémon's name and metadata. A team that already holds more than two
Mega Pokémon can save its text without adding another. Deleting the team still
confirms before discarding unsaved input. Closing the team text pop-up with
unsaved changes asks before discarding them. Saving closes the pop-up.

**Fill** adds or removes points from the selected stat to reach 66 total,
within that stat's 0–32 bounds. It never changes another stat. If the selected
stat cannot absorb the full difference, the differing total stays uncommitted
and the editor reports it when you finish.

Record and reuse explicit **my in-game sets**, up to six copies per Browse
identity, representing the sets currently in your Pokémon Champions box.
Recording changes only Champion's Atlas, never Pokémon Champions, and does not
save the team itself. A base Pokémon and its Mega share a slot; ordinary Floette and
Floette-Eternal remain separate. Legacy Garchomp-Mega-Z slots normalize to the
Garchomp identity when read. When a canonical slot and its legacy Mega-Z
duplicate both exist, the canonical slot is kept and the duplicate is dropped
silently on startup, during sync, and when another device shares it. The removal
is permanent and keeps no backup. A lone legacy slot keeps its member and only
takes the canonical id. Malformed data remains unreadable and untouched.
Record individual committed sets from each set's actions or **Record all
in-game sets** below the team, never from the editor. These secondary
actions use the Save icon and appear only when a snapshot would change.
Marking a team current records its sets the same way. Tapping **Win** or
**Loss** on a Saved team also records its sets. When the team is not the
current team and recording would change something, a native confirmation asks
first, and declining still logs the result. Count corrections under **Edit** do
not record sets. A result from the **Log Game Result** shortcut records a
current team's sets when it joins the record. Recording is unavailable while
editing and never flushes pending editor input or a pending team name. A
Pokémon with no recorded set gains one, and a Pokémon with one recorded set has
it replaced. When a Pokémon has several recorded sets, one pop-up shows the
team's set beside every recorded copy and the user chooses which copy to
replace or **Keep recorded sets**; marking a team current on its team page shows
the same pop-up, and marking it current from the Saved list skips those Pokémon
and says how many need a choice. Each Saved team remembers which recorded copy
each of its Pokémon last recorded into or matched, and that syncs with the
team. Recording from a logged result replaces the remembered copy without
asking; with none remembered, **Win** and **Loss** show the same pop-up and a
shortcut result skips that Pokémon and says how many need a choice. Otherwise
the app never picks among several copies. Identical snapshots do
not prompt, and a team set that matches any recorded copy does not show a Record
action. Canceling preserves every slot. Validate the entire batch before the
choice and write it atomically, retaining unrelated snapshots. Reject stale
teams, account changes, duplicate incoming Browse identities, and conflicting
eligible-slot changes during the choice without overwriting data.

Snapshots remain independent of teams. Team edits do not update them, and
deleting a team does not delete them. Recording never seeds sets from teams and
creates no snapshot history, and the app keeps no in-game set backups.

The **In-game sets** page, reached from the account menu or the recording
pop-up, lists every recorded set grouped by Pokémon. Each copy has a
**Remove** button with native confirmation. Tapping a field on a recorded set
opens the set editor on it, without the Pokémon section because a recorded set
cannot change species. A set without an item shows no item control on its
card; add an item from the editor's Details tab, reached through Ability. When a
Pokémon has several recorded sets, the editor shows **Set N of M** with previous
and next buttons that save the open set and move to its neighbour on the same
section.

One search box finds or adds a Pokémon. Picking a recorded Pokémon filters the
page to it with a removable chip. Unrecorded Pokémon from the current
regulation and the catalog are listed with **Add**; picking one creates its
first set and opens the editor on it, and it stays visible while the page is
filtered. The **+** button on a recorded Pokémon creates another copy, up to
six. Recruit Ranch picks a random nature, ability and moves and spreads the
stats randomly, so a new set cannot match it; the app seeds it with the most
common catalog set for that Pokémon in the current battle format (then any
format, then the Pokémon's first recorded set for a copy, or a blank set for a
new Pokémon), always without an item. Until the new set is edited, the editor
offers **Discard new
set**, which removes it. **Done** keeps the set with any edits, and **Cancel**
keeps the seeded set. Once edited or closed, the set is removed with
**Remove**.

The Saved list offers **Record N in-game sets** when a Saved team has a Pokémon
with no in-game set. It records only those Pokémon and never replaces a recorded
set. When Saved teams list the same unrecorded Pokémon with different sets, the
first team in Saved order wins.

Team cards show the expected VP spend to reach the team from the recorded
in-game sets, labelled **Estimated spend**, pricing each Pokémon from its
cheapest recorded copy. A Pokémon with a recorded set whose
team leaves out its ability, nature, a move, or EVs is priced from the most
common catalog set for the missing details, and the team's set list says how
many Pokémon were priced that way. The **VP spend** sort uses listed details
only, so its order can differ slightly from the totals on cards. The set
editor footer, full-set dialog, and member menu show the VP needed to change
that Pokémon's closest in-game copy to the shown set, and the editor's in-game
choices come from that closest copy.

When a snapshot exists, its item, ability, nature, and move values appear as
subtly source-labelled choices in the corresponding editor suggestion surfaces.
A snapshot EV/nature pair appears only when its Nature matches the selected
Nature. Selecting a matching spread changes its EV allocation and keeps the
selected Nature unchanged. Duplicate values appear once with their sources
combined.

Selecting a field suggestion changes only that field, except a spread suggestion
changes EVs and Nature together.

A whole-set suggestion previews structured changes,
including form and ordered moves; it discloses raw set text and saved metadata
changes before selection. Selecting the suggestion applies the complete saved
snapshot subject to normal editor and roster validation. Saved team cards do not
offer a direct reuse action.

Opening an editor focuses its section heading and never a text field, so no
keyboard opens on a phone. Focus is shown as a fill rather than a ring or
outline. Operation errors use alerts. Deliberate actions, including Wishlist
additions and removals, imports, collection moves, deletions, restorations,
copying, and in-game recording, use one temporary status message. The message
survives navigation but is not stored or replayed. Wishlist reordering,
autosaved fields, and background sync do not produce these messages.
Validation errors and failed shared imports remain available until corrected or
dismissed.

Background reconciliation remains active while an editor is mounted; the form
stays unchanged, and stale saves retain pending input rather than overwrite a
remote change or recreate a deleted team. The immutable original and the current
team synchronize across devices.

Saved teams can be deleted after confirmation, from the editor or the Saved row;
deleting from the editor returns to the Saved list. Deletion also discards
unsaved edits to that team. The app remembers the last successfully visited URL
and scroll position on this device for a bare-root reopen and returns to that
page after sign-in. With no remembered page, it opens Browse. Explicit links
take precedence, and a missing remembered detail falls back to browsing.
Editors and dialogs reopen closed. From outside Saved, the Saved tab reopens the
team that was open when you left Saved, if it is still in Saved; from inside
Saved, or after returning to the Saved list, it opens the list. The Browse tab
does the same for a team opened in Browse, until the app restarts.

A rightward swipe from the left screen edge follows the screen's Back link, a
downward swipe inside a dialog closes it as Escape does (the set editor keeps
its edits unless a swap is waiting), and dragging a Wishlist or Saved row left past half its width asks
to remove or delete it, while dragging a Wishlist row right saves the team and
opens it in Saved. On Browse, dragging a card right adds it to the Wishlist and
dragging a wishlisted card left removes it without asking, as its Wishlist
button does.

An explicit saved-team link, or a resumed link to a deleted saved team, keeps its
URL and shows a missing-team notice with a link back to the list.

Saving requires available app-local storage; clearing it removes local saves.
Only unsaved input prompts before navigation. Browse filters and
position remain device-local.

Similarity counts shared Pokémon first, matching known item/ability/nature/EV
fields and moves next, then uses result ordering for ties. Teams in the current
regulation count, and so do earlier-regulation teams whose suggested form is
legal in the current regulation. A suggestion whose resolved form appears with
one complete set in several teams keeps that set; otherwise the app assembles the
most common item, the most common ability among sets holding that item, the most
common Nature and EV pair for those, and the four most frequent moves. Counts
favor better-placed and recent teams through a weighted vote (see
[Ranking and discovery](data-sources.md#ranking-and-discovery)). An item
another teammate holds is never reused, and a suggested Mega keeps its own Mega
Stone. Candidates rank by shared teammates, then by the form's weighted vote,
then by matching details for those teammates, then by
recency-adjusted results, regulation, and credentials. Sources need not match the
fixed five members exactly. Source result claims are not attributed to the
user's edited team. Exact forms remain distinct.

The **Details** pop-up holds the team name and the original team's
results, source links, paste link, and replica code. The original team stays
stored with the saved team, but it cannot be restored from Saved.

The two-Mega limit applies to Pokémon replacement suggestions.

The **Swaps** pop-up lists whole-set replacements. The first rows cover at most
one per slot, each taken from that slot's Pokémon suggestions in the set editor.
Further rows follow in ranked order, each Pokémon once on the slot where it
ranks best; a slot can repeat. Rows backed by a team sharing three or more
teammates come first, ranked by the weighted vote of those teams. The remaining
rows follow by shared teammates, then by how often the suggested Pokémon is
paired with the rest of the team on the current regulation's Smogon ladder for
the chosen format, so a team that few catalog teams resemble still gets
suggestions. A row that would lower the team's ladder pairing is dropped unless
it is that slot's only idea. Sets from other favorite teams rank in the same
list and count as much as the best-placed supporting team once they share three
teammates. Applying replaces the whole set and leaves **Revert changes**
available. **Swap in a specific Pokémon** looks one resolved form up across
every slot. Swaps stay unavailable while team text is unsaved or an editor is
open, and a team already holding two Mega Pokémon is not offered another.

Changed item, ability, move, and Pokémon names must be known to the app. An
unchanged legacy value stays accepted, and a committed value uses its canonical
spelling. Each item can be held by only one team member. Custom team import and
Wishlist import remain permissive.

Catalog item, ability, and move suggestions show the value with provenance
labels: **Original** for the original team's value, **In-game** for the
recorded in-game set, **Favorite** for a value from a matching set in another
favorite team, and **Movepool** for a move no catalog team recorded. Favorite
values rank after Original and In-game values. Items another teammate already
holds are not offered. Move suggestions include the species' movepool, which
ranks after catalog observations. In the set editor's Pokémon
suggestions, favorite teams' sets rank among catalog suggestions by shared
teammates until a name is typed, then they list first. Tapping a row there
loads that set into the pop-up only, as a waiting swap. Details, EVs, and Moves
edit the waiting set; **Apply swap** saves it, and Cancel or swiping out
discards it. Teams of Unknown regulation count toward item, ability, move, and
Nature totals but carry no vote, so their values rank after every voted value.

EV spread suggestions include only complete, standard pairs whose Nature matches
the selected Nature and whose spread resolves to the current battle form.
Matching immutable original and in-game pairs come first. Exact duplicate pairs
appear once with their source labels combined. A catalog pair whose best source
team shares four or more teammates ranks first, more shared teammates first,
then by that team's matching set details. Remaining pairs rank by the weighted
vote of current-regulation sets holding the edited set's item (skipped for a
Mega form, whose stone is fixed), then by the overall vote, then by the best source team's shared teammates and matching
details, then by recency-adjusted results, regulation, and credentials. Total
observations break ties before publication date or ID. The overall vote adds each pair's share of that Pokémon's sets on the current
regulation's Smogon ladder for the chosen format, counted as that fraction of
one top-placed team. Ladder pairs no catalog team recorded join the same list
with no source label; ladder data from another
regulation is listed with no vote. When no pair exists, one computed spread
built from the Nature and base Speed is offered, so a set with a standard Nature
always has a suggestion. Catalog counts use catalog observations only. Original and in-game suggestions retain their source
icons and do not fill in unpublished original EVs. The list sits under the
heading **Atlas picks**, whose Help topic explains the order. The set's own
spread shows above the list as **Your spread**, with **Adjust EVs manually**,
and is never listed as a pick. Picks form a table with one column per stat; the
header marks the Nature's raised and lowered stats. Under each pick, signed
numbers show the points added (green) and removed (red) against a complete
current spread, and a line names the effect: **Hits harder** or **Less damage**
when Atk plus SpA differ by 3 or more, **Faster** or **Slower** on any Speed
difference, bulk wording when HP plus Def or HP plus SpD differ by 3 or more,
otherwise **About the same**. Without a complete current spread the line
describes the pick itself (**Hits hard**, **Fast**, **Bulky**) and no deltas
show. Chips filter the whole ranked list by one effect at a time; a chip shows
only when it matches some picks but not all, and picking a spread clears it.
Icons mark picks and Nature tiles from the original team, the in-game set and
favorite teams; the Atlas picks and Nature Help topics explain them.

Original field suggestions use exact Pokémon identity or a successfully
resolved matching battle form, never unrelated base forms. In-game field values
follow original values and precede catalog values.

The app ranks recorded sets rather than
solving survive, KO, or outspeed benchmarks. It does not show a catalog Speed
percentile or offer a calculator handoff.

Custom text import starts from **Add custom team** in Saved with a required name and complete
Showdown-style paste. It accepts exactly six unique Pokémon, each with an item,
ability, nature, EVs, and four unique moves. Export the text from
[Pokémon Showdown Teambuilder](https://play.pokemonshowdown.com/teambuilder)
and paste it into Champion's Atlas. Imported text becomes the immutable original
snapshot, where nickname, gender, and unknown lines remain intact; IVs, level,
and Tera Type are omitted from displayed and exported Champions text. Custom
teams are saved locally under the current regulation with legality unverified and
no published result claims.

The iOS share extension accepts one Poképaste link found anywhere in the shared
text, a paste ID shared on its own, or one YouTube video link; a Poképaste link
wins when both appear. It saves the link as soon as it opens, and opening Atlas
finishes the import in **Wishlist**. A video bookmarks the catalog teams linked
to it; otherwise Atlas reads the video description on the phone and imports its
Poképaste links. A description link that a catalog team uses bookmarks that team
and adds the video to the bookmark's sources, including when the bookmark
already exists. When a video has several teams, Atlas lists them unchecked and
adds only the ones chosen. Once
the queue empties, Atlas opens the team from the last share when that share
added exactly one team.
The manual fallback, **Add a Poképaste** on the Wishlist list, accepts a
`pokepast.es` link or 16-character paste ID and stays on the list.
An existing bookmark for the link is returned unchanged. A catalog match is
bookmarked with its source metadata without a network request. Otherwise the
app fetches the paste
directly from Poképaste and applies the same six-set requirements as custom text
import. A failed shared import remains queued for retry or dismissal from the
Wishlist list or team detail, without deleting a saved team. File, screenshot,
rental-code, and social-post imports are out of scope.

Export current sets with Champions EV normalization, using 0–32 per stat. Omit
IVs, level, Tera Type, and unknown values. Never assign edited teams new rental
codes.

Similarity can suggest alternatives without AI. It cannot recover unpublished
spreads. Any borrowed or inferred spread must remain separate from sourced data.

**Wishlist** and **Saved** are collections over the same saved-team records. A
record with the `wishlist` collection lives only in Wishlist; every other
record, including older ones marked `my-teams` or `saved`, is a Saved team.
Saved lists every team outside Wishlist, and each opens in a full editor from its
row; deleting a team deletes it and its record. Each collection has its own
page and tab. **Save** on a Wishlist team moves the same record into Saved, and
**Move to Wishlist** in the Saved editor moves it back, each without changing its
ID, original snapshot, edits, or sources. Moving to Wishlist asks for
confirmation first, is unavailable while edits are pending, and rejects
stale records or a conflicting copy already in Wishlist. Separate
copies are never merged. Wishlist holds only teams whose sets match their
original, so Browse bookmarks and **Save** always open the original sets:
moving a team with set edits to Wishlist is refused, because
Saved keeps edited teams. A rename alone does not count as an edit.

Any Saved team can be starred as a favorite with the star beside its
name in the editor or on its Saved row; Wishlist shows no star. The star syncs
like the record. The Saved **Favorites** filter lists only starred teams and is
on by default; the choice is remembered on this device. While it is on,
reordering is paused (turn it off to reorder), and it stays when opening a team
and returning. With no starred teams, Saved offers **Show all**. Teams from the
earlier Favorites list read as starred Saved teams.

Wishlist Pokémon search matches the saved roster, including edits on records
saved before Wishlist required unedited sets, rather than the original catalog
roster. All selected Pokémon must match, using the same
base and Mega identities as Browse. Search does not change saved records. It
stays active when opening a bookmark and returning to the list, but resets on
reload or a new visit. Wishlist search is independent of Browse filters.

Wishlist has the same item, ability, and move constraints as Browse for each
selected Pokémon, plus **With EVs only**. The With EVs choice is remembered on
this device and pauses reordering while on. Saved has the Pokémon search but no
constraint filters.

With no Wishlist filters active, bookmarks reorder manually. New bookmarks
appear first without changing the relative order of existing bookmarks. Saved
uses the same order rules while Favorites and Pokémon filters are off. The order
persists across reloads and syncs with the account. Saved and Wishlist each have
a **Sort** menu offering **Manual order** and **VP spend**; Saved also offers
**Win rate**. Win rate puts the highest win percentage first, more games first
on equal rates, and teams with no games last. VP spend puts the lowest expected
VP spend first, ties in manual order. Reordering is paused unless Manual order
is selected. Manual order is the default, and each list remembers its choice on
this device.

Each Saved row has a swords toggle marking it as the **current team**. Marking
a team current records its in-game sets. The current team is always listed
first in Saved, under every sort. Its row has no
reorder arrows and no other team can move above it; newly saved teams appear
directly below it. Marking a team clears the marker on any other team of the
same format. Marking or unmarking never changes the manual order: a team that
stops being current returns to its own place. Only one team per format is
current at a time. The marker syncs with the account and is cleared when the
team moves to Wishlist. The current team stays listed while Favorites is on,
even when unstarred, but Pokémon filters still apply to it.

The catalog **Wishlist** button adds a bookmark or immediately removes the
matching saved Wishlist copy and its edits; Saved copies remain unchanged.
If multiple Wishlist records match, remove them individually in Wishlist rather
than deleting them together. Using a bookmarked catalog team promotes the same
record; if multiple bookmarks match, choose one in Wishlist. Removal rejects a
record that is no longer a bookmark so a stale control cannot delete a promoted
team. Selecting a bookmark in Wishlist opens its saved sets, copyable team text,
and retained original source evidence; a bookmark without a current catalog
match stays usable with its saved roster and no catalog details link. Both
collections share the same storage ceiling and sync path (see
[storage and sync](firebase.md)).

The iOS app uses native Google sign-in, app-local storage, and Firebase sync.
After a successful sign-in, it can open saved data offline; sync resumes when
connected. A first sign-in may require connectivity. **Copy sync log** in
**Settings** copies the device's last 20 sync failures as JSON for
troubleshooting. Deleting the account leaves saved data on the device. Sync
failure reports, account deletion, native setup, and signing are described in
[iOS installation and Firebase sync](firebase.md).

## On-screen text

- Each fact appears once per screen. A title, a label and a note never repeat it.
- A section whose content explains itself has no title.
- Secondary detail sits behind a tap: a disclosure, a pop-up, or Help.
- Helper text is one short sentence.

## Pop-up buttons

Every pop-up ends with a footer with one primary button at the right edge.
**Cancel**, where present, sits at the left edge, deliberately away from the
primary button; a lone **Done** or **Close** sits at the right. No pop-up has
an X in its header; the X icon only clears a field or removes a chip or row.

- **Done** (primary) closes the pop-up and keeps what it shows. It first
  commits valid pending input; if input is invalid the pop-up stays open and
  says why.
- **Cancel** (quiet) appears only where the pop-up can put everything back, and
  closes it with nothing changed: the set editor, **Adjust EVs manually**, and
  any pop-up whose primary button is a named action.
- A named action (primary) replaces Done when nothing happens until it is
  pressed: **Apply swap**, **Save team text**, **Record set**.
- **Close** (quiet) is the only button on a pop-up with nothing to change:
  help, a full set, published paste text.
- **Back** (quiet) sits at the top of a view inside a pop-up and returns to the
  previous view without closing.
- Swiping down, tapping outside, and Escape do what Done does. Where the
  primary button is a named action they do what Cancel does.
- Destructive actions use the red quiet style and confirm with the system
  prompt.

## Future scope

- AI integration and separately verified subscription/API billing options.
- Screenshot and team-ID import.

## Acceptance criteria

- Two selected Pokémon must both appear in every result.
- An item/move/ability constraint must match the intended team member.
- Forms and Megas match the explicit selection consistently.
- Opening several teams and returning preserves filters, sort, and scroll.
- Reloading a filtered URL restores its filters.
- Ranking checks reproduce every agreed comparison in
  [data sources](data-sources.md).
- Old regulations remain discoverable and visibly labeled.
- Unknown placements, tiers, spreads, and legality are not fabricated.
- Reimporting does not create duplicate teams or erase valid cached data on failure.
- Saved teams survive reload and app reopening without a cloud account.
- Mobile layout and reduced-motion behavior work; state
  transitions are smooth without disturbing browsing position.
