# Product specification

Champion's Atlas is an iOS app that helps you choose Pokémon Champions doubles
and singles teams. Browser development, preview, and tests are local tools, not
a supported website or PWA.

This document holds only what the code cannot show: things the app must never
do, conventions for screens not yet written, and scope. Current behavior is
defined by the code, the tests in `test/`, and the feature files in
`.agents/skills/verify-champions-atlas/features/`. Do not describe a feature
here; pin it with a test or a feature file.

## Rules

- Never silently modify an imported team. A saved team keeps an immutable
  original beside its editable copy, and a refreshed catalog never rewrites
  that original.
- Never fabricate unknown placements, tiers, spreads, natures, or legality. An
  unknown detail never satisfies a filter. A borrowed or inferred spread stays
  labelled apart from sourced data.
- Benchmarks and Matchups are estimates from Smogon's damage calculator against
  each opposing Pokémon's likely set. In Doubles that is its top Pikalytics
  build when it has one, and Matchups can switch builds; otherwise it is the
  most common catalog set. A spread the set lacks comes from the catalog or is
  inferred. They are never stored on a team.
- Suggestions and estimates prefer the current regulation and fall back to
  earlier ones only for missing data; searching for a Pokémon by name looks at
  every regulation.
- Source result claims describe the original team. Never attribute them to an
  edited team, and never give an edited team a rental code.
- Structured edits keep nicknames and untouched lines and never guess a value.
- Recording in-game sets changes only Champion's Atlas, never Pokémon
  Champions. Recorded sets are independent of teams: team edits and deletions
  leave them alone, and the app keeps no history or backup of them.
- The app chooses among several recorded copies of a Pokémon only when the
  team remembers which copy it last used, or when exactly one copy holds an
  item. Otherwise the user chooses from the Pokémon's card on the saved team,
  and canceling changes nothing. The card offers that choice whenever the
  Pokémon has several copies, so a recorded set can be recorded into another
  copy; the copy it was on keeps its set.
- Never overwrite saved data that cannot be read, and never drop teams to make
  sync fit. Separate copies of a team are never merged.
- Saved teams work without an account and survive reload and reopening.
- Opening a team and returning keeps Browse filters, sort, and scroll position.
  Browse filters live in the URL.
- An item, move, or ability filter must match the same team member as its
  Pokémon. A base Pokémon and its Mega share one Browse identity; this never
  changes imported forms, exports, or battle calculations.
- Opening an editor never focuses a text field, so no keyboard opens. Focus is
  shown as a fill, not a ring or outline.
- A deliberate action shows one temporary status message. Autosaved fields,
  reordering, and background sync show none. Operation errors use alerts.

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
  closes it with nothing changed: the set editor and any pop-up whose primary
  button is a named action.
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

## Scope

- Tournament details support team selection. There is no separate
  tournament-browsing product.
- Not imported: Limitless API, VGC History, and MetaVGC. PokéKit stays
  later-use only, because aggregate spreads are not proof of an individual
  team's build. No paid API, scraper, or subscription.
- Out of scope: file, screenshot, rental-code, and social-post imports; a Speed
  percentile; a calculator handoff.
- Later: typed questions answered by AI over these calculations, with
  separately verified billing; screenshot and team-ID import.
